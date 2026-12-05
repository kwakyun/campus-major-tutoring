import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { AuthService, type LoginInput, type RegisterInput } from "./auth.service";
import { CurrentUser } from "./current-user.decorator";
import { SESSION_TTL_SECONDS } from "./session-token.util";
import type { SessionUser } from "./session-user";
import { SESSION_COOKIE_NAME, SessionGuard } from "./session.guard";

function getCookieOptions(maxAgeMs: number) {
  const isProd = (process.env.APP_ENV ?? "local") === "production";
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isProd,
    maxAge: maxAgeMs,
  };
}

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  @HttpCode(201)
  async register(
    @Body() body: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(body ?? {});
    res.cookie(
      SESSION_COOKIE_NAME,
      result.sessionToken,
      getCookieOptions(SESSION_TTL_SECONDS * 1000),
    );
    return { user: result.user };
  }

  @Post("login")
  @HttpCode(200)
  async login(
    @Body() body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body ?? {});
    res.cookie(
      SESSION_COOKIE_NAME,
      result.sessionToken,
      getCookieOptions(SESSION_TTL_SECONDS * 1000),
    );
    return { user: result.user };
  }

  @Post("logout")
  @HttpCode(204)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookieValue = req.cookies?.[SESSION_COOKIE_NAME];
    await this.authService.logout(cookieValue);
    res.cookie(SESSION_COOKIE_NAME, "", getCookieOptions(0));
  }

  @Get("me")
  @UseGuards(SessionGuard)
  async me(@CurrentUser() user: SessionUser) {
    return this.authService.getMe(user);
  }
}
