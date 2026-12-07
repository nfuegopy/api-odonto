import { ConfigService } from '@nestjs/config';
import * as net from 'net';
import * as nodemailer from 'nodemailer';
import { buildMailTransportOptions } from './mail-transport.options';

const cfg = (values: Record<string, string | undefined>) =>
  new ConfigService(values);

describe('buildMailTransportOptions', () => {
  it('omits auth when MAIL_USER is empty (local Mailpit)', () => {
    const o = buildMailTransportOptions(
      cfg({
        MAIL_HOST: '127.0.0.1',
        MAIL_PORT: '1125',
        MAIL_USER: '',
        MAIL_PASS: '',
      }),
    );
    expect(o).toEqual({
      host: '127.0.0.1',
      port: 1125,
      secure: false,
      tls: { rejectUnauthorized: true },
    });
    expect('auth' in o).toBe(false);
  });

  it('omits auth when MAIL_USER is missing or blank', () => {
    expect('auth' in buildMailTransportOptions(cfg({ MAIL_HOST: 'h' }))).toBe(
      false,
    );
    expect('auth' in buildMailTransportOptions(cfg({ MAIL_USER: '   ' }))).toBe(
      false,
    );
  });

  it('keeps auth, SSL and TLS flags when credentials are configured', () => {
    const o = buildMailTransportOptions(
      cfg({
        MAIL_HOST: 'smtp.example.test',
        MAIL_PORT: '465',
        MAIL_SECURE: 'true',
        MAIL_USER: 'cuenta@example.test',
        MAIL_PASS: 'fixture-pass',
        MAIL_IGNORE_TLS: 'true',
      }),
    );
    expect(o).toEqual({
      host: 'smtp.example.test',
      port: 465,
      secure: true,
      auth: { user: 'cuenta@example.test', pass: 'fixture-pass' },
      tls: { rejectUnauthorized: false },
    });
  });

  it('regression: sends through a server that advertises AUTH when no user is configured', async () => {
    // Servidor SMTP mínimo que anuncia AUTH (como Mailpit con --smtp-auth-accept-any).
    const received: string[] = [];
    const server = net.createServer((socket) => {
      socket.write('220 fake ESMTP\r\n');
      let inData = false;
      socket.on('data', (buf) => {
        for (const line of buf.toString().split('\r\n').filter(Boolean)) {
          if (inData) {
            if (line === '.') {
              inData = false;
              socket.write('250 OK queued\r\n');
            }
            continue;
          }
          received.push(line.split(' ')[0].toUpperCase());
          if (/^EHLO/i.test(line))
            socket.write('250-fake\r\n250 AUTH PLAIN LOGIN\r\n');
          else if (/^AUTH/i.test(line))
            socket.write('535 no auth expected\r\n');
          else if (/^DATA/i.test(line)) {
            inData = true;
            socket.write('354 go\r\n');
          } else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
          else socket.write('250 OK\r\n');
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as net.AddressInfo).port;
    try {
      const transport = nodemailer.createTransport(
        buildMailTransportOptions(
          cfg({
            MAIL_HOST: '127.0.0.1',
            MAIL_PORT: String(port),
            MAIL_USER: '',
            MAIL_PASS: '',
          }),
        ),
      );
      await transport.sendMail({
        from: 'no-reply@example.test',
        to: 'destino@example.test',
        subject: 's',
        text: 't',
      });
      expect(received).not.toContain('AUTH');
      expect(received).toContain('DATA');
      transport.close();
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});
