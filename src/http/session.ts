import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { compare, hashSync } from "bcryptjs";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import type { Request } from "express";
export type Role = "director" | "observer" | "analyst";
export type Call = Request & { actor: Role; request: string };
const roles: Role[] = ["director", "observer", "analyst"];
const shared = !!process.env.DATABASE_URL;
const secret = process.env.JWT_SECRET || randomBytes(48).toString("hex");
if (shared && (process.env.JWT_SECRET ?? "").length < 32)
  throw new Error("Set a shared signing key of at least 32 characters");
const credentials = new Map(
  roles.map((role) => {
    const pass = process.env[role.toUpperCase() + "_PASSWORD"];
    if (shared && !pass) throw new Error("Configure role passwords");
    return [role, hashSync(pass || role + "-local", 10)];
  }),
);
const claims = { issuer: "umbra", audience: "console" };
export async function signIn(name: Role, password: string) {
  if (!(await compare(password, credentials.get(name)!)))
    throw new UnauthorizedException("The console or password is not correct");
  return {
    role: name,
    token: jwt.sign({}, secret, {
      ...claims,
      subject: name,
      expiresIn: (process.env.SESSION_TTL || "45m") as "45m",
    }),
  };
}
export const Allow = (...list: Role[]) => SetMetadata("roles", list);
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Call>();
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (!token) throw new UnauthorizedException("Sign in to continue");
    try {
      const { sub } = jwt.verify(token, secret, {
        ...claims,
        algorithms: ["HS256"],
      });
      if (!roles.includes(sub as Role)) throw new Error("unknown subject");
      req.actor = sub as Role;
    } catch (e) {
      throw new UnauthorizedException(
        e instanceof jwt.TokenExpiredError
          ? "Your session has expired"
          : "The session is not valid",
      );
    }
    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(
      "roles",
      [context.getHandler(), context.getClass()],
    );
    if (allowed && !allowed.includes(req.actor))
      throw new ForbiddenException(
        `The ${req.actor} console may not use this operation`,
      );
    return true;
  }
}
