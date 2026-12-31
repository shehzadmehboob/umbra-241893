import { ArgumentsHost, Catch, HttpException } from "@nestjs/common";
import type { Response } from "express";
import type { Call } from "./session";
const busy = new Set(["55P03", "57014", "40P01", "40001"]);
const down = /^(08|57P0|53|3D000)|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT/;
/** One error body for every refusal: status, message and request identifier. */
@Catch()
export class ErrorShape {
  catch(e: any, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Call>();
    let status = 500,
      message = "The service could not complete the request",
      error = "Internal Server Error";
    const code = String(e?.driverError?.code ?? e?.code ?? "");
    if (e instanceof HttpException) {
      status = e.getStatus();
      const body = e.getResponse() as { message?: string | string[] };
      message = [body.message ?? e.message].flat().join("; ");
      error = e.name.replace(/Exception$/, "");
    } else if (code === "23505") {
      status = 409;
      error = "Conflict";
      message = "Another decision was accepted first";
    } else if (busy.has(code)) {
      status = 503;
      error = "Busy";
      message = "The campaign is busy. Send the same command again.";
      res.setHeader("Retry-After", "1");
    } else if (
      down.test(code) ||
      /connection|connect|terminat/i.test(String(e?.message))
    ) {
      status = 503;
      error = "Database Unavailable";
      message = "The authoritative record is unavailable. Nothing was decided.";
      res.setHeader("Retry-After", "2");
    } else if (typeof e?.status === "number" && e.status < 500) {
      status = e.status;
      error = "Bad Request";
      message = "The request could not be read";
    }
    res.locals.outcome = status >= 500 ? `${error} ${code}`.trim() : message;
    if (status === 500)
      console.error(
        JSON.stringify({ request: req.request, error: String(e?.message) }),
      );
    if (!res.headersSent)
      res
        .status(status)
        .json({ statusCode: status, error, message, request: req.request });
  }
}
