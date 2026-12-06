export interface IEmailProvider {
  /** `textBody`: versión de texto plano opcional (multipart/alternative). */
  sendEmail(
    to: string,
    subject: string,
    htmlBody: string,
    textBody?: string,
  ): Promise<void>;
}
