
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

import { User } from '../../user/entities/user.entity';
import { UserSession } from '../entities/user-session.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(UserSession)
    private readonly userSessionRepository: Repository<UserSession>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),

      secretOrKey:
        configService.get<string>('JWT_SECRET') ?? '',
    });
  }

  async validate(payload: any) {
    if (
      typeof payload?.sub !== 'string' ||
      typeof payload?.sid !== 'string'
    ) {
      return null;
    }

    // Load the user together with their current database role.
    const user = await this.userRepository.findOne({
      where: {
        id: payload.sub,
      },
      relations: {
        role: true,
      },
    });

    if (!user || !user.isActive) {
      return null;
    }

    // Require an active, unexpired session belonging to this user.
    const session = await this.userSessionRepository.findOne({
      where: {
        id: payload.sid,
        user: { id: user.id },
        isActive: true,
        expiresAt: MoreThan(new Date()),
      },
    });

    if (!session) {
      return null;
    }

    // Return the authenticated user with their current role.
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role?.name ?? null,
    };
  }
}
