import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../../database/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

describe('AuthService', () => {
  let service: AuthService;

  const mockUser = {
    id: 'user-uuid-1',
    phoneNumber: '+919876543220',
    email: 'rohan.verma@example.com',
    fullName: 'Rohan Verma',
    avatarUrl: null,
    role: 'RESIDENT',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    residentProfile: {
      id: 'res-uuid-1',
      userId: 'user-uuid-1',
      stayraResidentId: 'STR-RES-202609-0842',
      emergencyContactName: 'Rajesh Verma',
      emergencyContactPhone: '+919876543299',
      kycStatus: 'VERIFIED',
      kycDocumentType: 'AADHAAR',
      lifetimeReputationScore: 4.9,
      createdAt: new Date(),
    },
    ownerProfile: null,
    staffProfile: null,
  };

  const mockPrismaService = {
    user: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.phoneNumber === '+919876543220' || where.id === 'user-uuid-1') {
          return Promise.resolve(mockUser);
        }
        return Promise.resolve(null);
      }),
      create: jest.fn().mockImplementation(({ data }) => {
        return Promise.resolve({
          ...mockUser,
          id: 'new-user-id',
          phoneNumber: data.phoneNumber,
          fullName: data.fullName,
          role: data.role,
        });
      }),
    },
  };

  const mockJwtService = {
    sign: jest.fn().mockReturnValue('mock-jwt-token'),
    verify: jest.fn().mockReturnValue({ sub: 'user-uuid-1', phoneNumber: '+919876543220', role: 'RESIDENT' }),
  };

  const mockConfigService = {
    get: jest.fn().mockImplementation((key: string) => {
      if (key === 'JWT_ACCESS_SECRET') return 'test-access-secret';
      if (key === 'JWT_REFRESH_SECRET') return 'test-refresh-secret';
      return null;
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('sendOtp', () => {
    it('should generate and return OTP in development', async () => {
      const result = await service.sendOtp('+919876543220');
      expect(result.success).toBe(true);
      expect(result.message).toContain('+919876543220');
      expect(result.debugOtp).toBe('123456');
    });
  });

  describe('verifyOtp', () => {
    it('should verify OTP and return auth session for existing user', async () => {
      await service.sendOtp('+919876543220');
      const session = await service.verifyOtp({
        phoneNumber: '+919876543220',
        otp: '123456',
      });

      expect(session).toBeDefined();
      expect(session.user.phoneNumber).toBe('+919876543220');
      expect(session.user.role).toBe('RESIDENT');
      expect(session.residentProfile?.stayraResidentId).toBe('STR-RES-202609-0842');
      expect(session.tokens.accessToken).toBe('mock-jwt-token');
      expect(session.tokens.refreshToken).toBe('mock-jwt-token');
    });

    it('should fail with invalid OTP', async () => {
      await service.sendOtp('+919876543220');
      await expect(
        service.verifyOtp({
          phoneNumber: '+919876543220',
          otp: '999999',
        }),
      ).rejects.toThrow();
    });
  });

  describe('getCurrentSession', () => {
    it('should return session for authenticated user', async () => {
      const session = await service.getCurrentSession('user-uuid-1');
      expect(session.user.id).toBe('user-uuid-1');
      expect(session.user.fullName).toBe('Rohan Verma');
    });
  });
});
