import { NextRequest, NextResponse } from "next/server";
import { getDataSource } from "@/lib/datasource";
import { User } from "@/lib/entities/User";
import { hashPassword } from "@/lib/auth";
import { sendPasswordResetEmail } from "@/lib/email";
import crypto from "crypto";

export async function POST(req: NextRequest) {
  try {
    const { email, token, newPassword } = await req.json();

    const ds = await getDataSource();
    const userRepo = ds.getRepository(User);

    if (email && !token) {
      const user = await userRepo.findOne({ where: { email: email.toLowerCase() } });
      if (!user) {
        return NextResponse.json({ success: true });
      }
      const resetToken = crypto.randomBytes(32).toString("hex");
      const expires = new Date(Date.now() + 3600000).toISOString();
      await userRepo.update({ id: user.id }, {
        resetPasswordToken: resetToken,
        resetPasswordExpires: expires,
      });
      const resetUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/reset-password?token=${resetToken}`;
      console.log(`[reset-password] token for ${email}: ${resetUrl} expires ${expires}`);
      try {
        await sendPasswordResetEmail(email, resetToken);
      } catch (mailErr) {
        console.error("[reset-password] sendPasswordResetEmail failed:", mailErr);
        // still return success to avoid leaking, but in dev expose URL to unblock testing
        if (process.env.NODE_ENV !== "production") {
          return NextResponse.json({ success: true, debugUrl: resetUrl, warning: "email failed, use debugUrl" });
        }
        return NextResponse.json({ success: true });
      }
      if (process.env.NODE_ENV !== "production") {
        return NextResponse.json({ success: true, debugUrl: resetUrl });
      }
      return NextResponse.json({ success: true });
    }

    if (token && newPassword) {
      const rawToken = typeof token === "string" ? token.trim() : "";
      const rawPassword = typeof newPassword === "string" ? newPassword : "";
      if (!rawToken) {
        return NextResponse.json({ error: "Reset token required" }, { status: 400 });
      }
      if (!rawPassword || rawPassword.length < 6) {
        return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
      }

      // Use findOne + JS expiry check instead of DB string comparison (VARCHAR2 lexical + QueryBuilder alias issues)
      const user = await userRepo.findOne({ where: { resetPasswordToken: rawToken } });
      if (!user || !user.resetPasswordExpires) {
        return NextResponse.json({ error: "Invalid or expired token" }, { status: 400 });
      }
      const expiresDate = new Date(user.resetPasswordExpires);
      if (isNaN(expiresDate.getTime()) || expiresDate <= new Date()) {
        return NextResponse.json({ error: "Invalid or expired token" }, { status: 400 });
      }

      const hash = await hashPassword(rawPassword);
      await userRepo.update({ id: user.id }, {
        passwordHash: hash,
        resetPasswordToken: null as any,
        resetPasswordExpires: null as any,
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  } catch (error) {
    console.error("Password reset error:", error);
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
