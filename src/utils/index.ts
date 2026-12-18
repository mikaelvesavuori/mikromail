import { promises as dnsPromises } from 'node:dns';

/**
 * Encode text using quoted-printable encoding
 * Follows RFC 2045 specification for MIME encoding
 */
export function encodeQuotedPrintable(text: string): string {
  // First convert line endings to CRLF
  const result = text.replace(/\r?\n/g, '\r\n');

  // Convert the string to UTF-8 bytes
  const utf8Bytes = new TextEncoder().encode(result);

  // Process each byte individually
  let encoded = '';
  let lineLength = 0;

  for (let i = 0; i < utf8Bytes.length; i++) {
    const byte = utf8Bytes[i];
    let chunk = '';

    // Only ASCII printable characters (except =) and space can be represented as is
    if ((byte >= 33 && byte <= 126 && byte !== 61) || byte === 32) {
      // A space at the end of a line must be encoded as =20 (RFC 2045 §6.7)
      const next = utf8Bytes[i + 1];
      if (byte === 32 && (next === 13 || next === 10 || next === undefined)) {
        chunk = '=20';
      } else {
        chunk = String.fromCharCode(byte);
      }
    } else if (byte === 13 || byte === 10) {
      // Keep CR and LF as is
      chunk = String.fromCharCode(byte);
      if (byte === 10) {
        // LF resets the line length
        lineLength = 0;
      }
    } else {
      // Encode all other bytes as =XX
      const hex = byte.toString(16).toUpperCase();
      chunk = `=${hex.length < 2 ? `0${hex}` : hex}`;
    }

    // Check if adding this chunk would exceed line length limit
    // Only add soft line breaks between characters, not in the middle of a sequence
    if (lineLength + chunk.length > 75 && !(byte === 13 || byte === 10)) {
      encoded += '=\r\n';
      lineLength = 0;
    }

    encoded += chunk;
    lineLength += chunk.length;
  }

  return encoded;
}

/**
 * Validates an email address using stricter rules
 */
export function validateEmail(email: string): boolean {
  try {
    // Reject any control characters outright (prevents header/envelope injection)
    // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional control-char rejection
    if (/[\x00-\x1F\x7F]/.test(email)) return false;

    // Split into local part and domain; quoted local parts are not supported
    const firstAt = email.indexOf('@');
    const lastAt = email.lastIndexOf('@');
    if (firstAt === -1 || firstAt !== lastAt) return false;

    const localPart = email.slice(0, firstAt);
    const domain = email.slice(firstAt + 1);

    // Basic rules for local part
    if (!localPart || localPart.length > 64) return false;

    // Check for invalid dot placement in local part
    if (
      localPart.startsWith('.') ||
      localPart.endsWith('.') ||
      localPart.includes('..')
    )
      return false;

    // Check for invalid characters in local part
    if (!/^[a-zA-Z0-9!#$%&'*+\-/=?^_`{|}~.]+$/.test(localPart)) return false;

    // Check domain
    if (!domain || domain.length > 255) return false;

    // Handle IP address domains
    if (domain.startsWith('[') && domain.endsWith(']')) {
      const ipContent = domain.slice(1, -1);

      if (ipContent.toLowerCase().startsWith('ipv6:')) {
        const ipv6 = ipContent.slice(5);
        // IPv6 literals must be hex groups and colons (optionally dots), nothing else
        return /^[0-9a-fA-F:.]+$/.test(ipv6) && ipv6.includes(':');
      }

      const ipv4Regex = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
      const ipv4Match = ipv4Regex.exec(ipContent);
      if (!ipv4Match) return false;

      // Each octet must be a number between 0 and 255
      return ipv4Match.slice(1).every((octet) => Number(octet) <= 255);
    }

    // Check for invalid dot placement in domain
    if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..'))
      return false;

    // Check domain parts
    const domainParts = domain.split('.');
    if (
      domainParts.length < 2 ||
      domainParts[domainParts.length - 1].length < 2 // TLD is less than 2 characters
    )
      return false;

    // Check domain parts
    for (const part of domainParts) {
      if (!part || part.length > 63) return false;
      // Domain part can't start or end with hyphen, and can only contain alphanumeric and hyphens
      if (!/^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(part)) return false;
    }
    return true;
  } catch (_error) {
    return false;
  }
}

/**
 * Extract a bare email address from a header-style address value.
 * Supports both "user@domain.com" and "Display Name <user@domain.com>" formats.
 */
export function extractEmailAddress(value: string): string {
  const trimmed = value.trim();
  const match = /<([^<>]+)>/.exec(trimmed);
  return match?.[1]?.trim() || trimmed;
}

/**
 * Returns true if the value contains any control characters
 * (used for envelope/EHLO values that bypass full validation)
 */
export function containsControlCharacters(value: string): boolean {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional control-char detection
  return /[\x00-\x1F\x7F]/.test(value);
}

/**
 * Helper function to verify SMTP server MX records
 */
export async function verifyMXRecords(domain: string): Promise<boolean> {
  try {
    const records = await dnsPromises.resolveMx(domain);
    return !!records && records.length > 0;
  } catch (_error) {
    return false;
  }
}

/**
 * Helper function to verify email domain has proper MX records
 */
export async function verifyEmailDomain(email: string): Promise<boolean> {
  try {
    const domain = email.split('@')[1];
    if (!domain) return false;
    return await verifyMXRecords(domain);
  } catch (_error) {
    return false;
  }
}
