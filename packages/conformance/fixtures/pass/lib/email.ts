import { Resend } from "resend";
const resend = new Resend(process.env.RESEND_API_KEY);
export async function sendEmail(to: string, subject: string, text: string) {
  return resend.emails.send({ from: "TestShift <noreply@testshift.com>", to, subject, text });
}
