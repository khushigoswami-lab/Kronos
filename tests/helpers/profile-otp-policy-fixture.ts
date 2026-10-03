import { createServer, type Server, type Socket } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

export interface MailboxCapture {
  port: number;
  waitForOtp(timeoutMs?: number, exclude?: string): Promise<string>;
  close(): Promise<void>;
}

/**
 * Loopback-only SMTP capture used by the production-mail code path.  It never
 * relays mail and retains just enough synthetic fixture data to extract OTPs.
 */
export async function startMailboxCapture(): Promise<MailboxCapture> {
  const messages: string[] = [];
  const server: Server = createServer((socket: Socket) => {
    let buffer = "";
    let inData = false;
    socket.write("220 profile-fixture.local ESMTP\r\n");
    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      while (true) {
        const delimiter = inData ? "\r\n.\r\n" : "\r\n";
        const index = buffer.indexOf(delimiter);
        if (index < 0) return;
        const value = buffer.slice(0, index);
        buffer = buffer.slice(index + delimiter.length);
        if (inData) {
          messages.push(value);
          inData = false;
          socket.write("250 accepted\r\n");
          continue;
        }
        const command = value.toUpperCase();
        if (command.startsWith("EHLO") || command.startsWith("HELO")) socket.write("250-localhost\r\n250 OK\r\n");
        else if (command.startsWith("MAIL FROM") || command.startsWith("RCPT TO")) socket.write("250 OK\r\n");
        else if (command === "DATA") { inData = true; socket.write("354 End data with <CR><LF>.<CR><LF>\r\n"); }
        else if (command === "QUIT") { socket.write("221 Bye\r\n"); socket.end(); }
        else socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Mailbox did not bind a loopback port");
  return {
    port: address.port,
    async waitForOtp(timeoutMs = 10_000, exclude?: string) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const code = [...messages].reverse().map((message) => message
          .replace(/=\r?\n/g, "")
          .replace(/=([0-9A-F]{2})/gi, (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
          .match(/letter-spacing:8px[^>]*>\s*(\d{6})\s*<\/span>/)?.[1])
          .find((candidate): candidate is string => Boolean(candidate) && candidate !== exclude);
        if (code) return code;
        await delay(50);
      }
      throw new Error("Synthetic mailbox did not receive an OTP");
    },
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}
