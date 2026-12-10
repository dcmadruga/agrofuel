import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { z } from "zod";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuthService } from "./auth.service.js";
import { Public } from "./auth.guard.js";

/** Login de desenvolvimento (AUTH_DEV_LOGIN=true, nunca em produção). */
@Controller("dev")
export class DevAuthController {
  constructor(private auth: AuthService) {}
  @Public()
  @Post("token")
  @HttpCode(200)
  token(@Body(new ZodPipe(z.object({ email: z.string().email() }))) body: { email: string }) {
    return this.auth.devToken(body.email);
  }
}
