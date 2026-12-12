import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import {
  AuthSessionResponse,
  AuthTokens,
  UserRole,
} from '@stayra/shared-types';
import { VerifyOtpInput } from '@stayra/validation-schemas';

interface StoredOtp {
  code: string;
  expiresAt: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly otpStore = new Map<string, StoredOtp>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async sendOtp(phoneNumber: string): Promise<{ success: boolean; message: string; debugOtp?: string }> {
    // Generate a 6-digit OTP
    const code = process.env.NODE_ENV === 'production' 
      ? Math.floor(100000 + Math.random() * 900000).toString()
      : '123456'; // Default static OTP for easy dev & testing

    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes TTL
    this.otpStore.set(phoneNumber, { code, expiresAt });

    this.logger.log(`📲 Generated OTP for ${phoneNumber}: [${code}] (expires in 5m)`);

    return {
      success: true,
      message: `OTP sent successfully to ${phoneNumber}`,
      ...(process.env.NODE_ENV !== 'production' ? { debugOtp: code } : {}),
    };
  }

  async verifyOtp(dto: VerifyOtpInput): Promise<AuthSessionResponse> {
    const { phoneNumber, otp, rolePreference } = dto;
    const stored = this.otpStore.get(phoneNumber);

    const isDevDefaultOtp = process.env.NODE_ENV !== 'production' && otp === '123456';
    const isStoredOtpValid = stored && stored.code === otp && Date.now() <= stored.expiresAt;

    if (!isDevDefaultOtp && !isStoredOtpValid) {
      throw new UnauthorizedException('Invalid or expired OTP code');
    }

    // Clear used OTP
    this.otpStore.delete(phoneNumber);

    // Look up or auto-provision user
    let user = await this.prisma.user.findUnique({
      where: { phoneNumber },
      include: {
        residentProfile: true,
        ownerProfile: true,
        staffProfile: true,
      },
    });

    if (!user) {
      const selectedRole: UserRole = rolePreference || 'RESIDENT';
      const yearMonth = new Date().toISOString().slice(0, 7).replace('-', '');
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);

      this.logger.log(`Creating new user account for ${phoneNumber} with role ${selectedRole}`);

      user = await this.prisma.user.create({
        data: {
          phoneNumber,
          fullName: selectedRole === 'OWNER' ? 'Property Host' : 'Stayra Resident',
          role: selectedRole,
          isActive: true,
          ...(selectedRole === 'RESIDENT'
            ? {
                residentProfile: {
                  create: {
                    stayraResidentId: `STR-RES-${yearMonth}-${randomSuffix}`,
                    kycStatus: 'UNVERIFIED',
                    lifetimeReputationScore: 5.0,
                  },
                },
              }
            : selectedRole === 'OWNER'
            ? {
                ownerProfile: {
                  create: {
                    businessName: 'Independent PG & Co-Living',
                    payoutAccountVerified: false,
                  },
                },
              }
            : {}),
        },
        include: {
          residentProfile: true,
          ownerProfile: true,
          staffProfile: true,
        },
      });
    }

    const tokens = this.generateTokens(user.id, user.phoneNumber, user.role as UserRole);
    return this.formatSession(user, tokens);
  }

  async refreshToken(refreshToken: string): Promise<AuthTokens> {
    try {
      const refreshSecret =
        this.configService.get<string>('JWT_REFRESH_SECRET') ||
        'stayra_jwt_super_secret_refresh_key_development_only_change_in_prod_512';

      const payload = this.jwtService.verify(refreshToken, { secret: refreshSecret });
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException('Invalid refresh token or inactive user');
      }

      return this.generateTokens(user.id, user.phoneNumber, user.role as UserRole);
    } catch {
      throw new UnauthorizedException('Refresh token is invalid or has expired');
    }
  }

  async getCurrentSession(userId: string): Promise<AuthSessionResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        residentProfile: true,
        ownerProfile: true,
        staffProfile: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User profile not found');
    }

    // Refresh active token for session check
    const tokens = this.generateTokens(user.id, user.phoneNumber, user.role as UserRole);
    return this.formatSession(user, tokens);
  }

  private generateTokens(userId: string, phoneNumber: string, role: UserRole): AuthTokens {
    const payload = { sub: userId, phoneNumber, role };

    const accessSecret =
      this.configService.get<string>('JWT_ACCESS_SECRET') ||
      'stayra_jwt_super_secret_access_key_development_only_change_in_prod_512';
    const refreshSecret =
      this.configService.get<string>('JWT_REFRESH_SECRET') ||
      'stayra_jwt_super_secret_refresh_key_development_only_change_in_prod_512';

    const accessToken = this.jwtService.sign(payload, {
      secret: accessSecret,
      expiresIn: '15m',
    });

    const refreshToken = this.jwtService.sign(payload, {
      secret: refreshSecret,
      expiresIn: '30d',
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: 15 * 60, // 900 seconds
    };
  }

  private formatSession(user: any, tokens: AuthTokens): AuthSessionResponse {
    return {
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        email: user.email ?? null,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl ?? null,
        role: user.role as UserRole,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
      residentProfile: user.residentProfile
        ? {
            id: user.residentProfile.id,
            userId: user.residentProfile.userId,
            stayraResidentId: user.residentProfile.stayraResidentId,
            emergencyContactName: user.residentProfile.emergencyContactName ?? null,
            emergencyContactPhone: user.residentProfile.emergencyContactPhone ?? null,
            kycStatus: user.residentProfile.kycStatus,
            kycDocumentType: user.residentProfile.kycDocumentType ?? null,
            lifetimeReputationScore: user.residentProfile.lifetimeReputationScore,
            createdAt: user.residentProfile.createdAt.toISOString(),
          }
        : null,
      ownerProfile: user.ownerProfile
        ? {
            id: user.ownerProfile.id,
            userId: user.ownerProfile.userId,
            businessName: user.ownerProfile.businessName ?? null,
            gstin: user.ownerProfile.gstin ?? null,
            payoutAccountVerified: user.ownerProfile.payoutAccountVerified,
            createdAt: user.ownerProfile.createdAt.toISOString(),
          }
        : null,
      staffProfile: user.staffProfile
        ? {
            id: user.staffProfile.id,
            userId: user.staffProfile.userId,
            assignedPropertyId: user.staffProfile.assignedPropertyId,
            jobTitle: user.staffProfile.jobTitle,
            canResolveTickets: user.staffProfile.canResolveTickets,
            createdAt: user.staffProfile.createdAt.toISOString(),
          }
        : null,
      tokens,
    };
  }
}
