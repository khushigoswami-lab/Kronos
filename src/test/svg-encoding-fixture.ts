import { createProfileAccessGrantCookie, hashProfileAccessGrantNonce, hashProfileAccessGrantRecipient } from "@/lib/profile-access-grant";

function utf16(xml: string, bigEndian: boolean): Buffer {
  const bytes = Buffer.from(xml, "utf16le");
  return bigEndian ? bytes.swap16() : bytes;
}

// U+013A/U+023A have a low byte of ':'; UTF-8 decoding invents a second
// namespace separator. Supplementary characters exercise surrogate decoding.
export const encodedSvgCases: [string, Buffer][] = [false, true].flatMap((bigEndian) =>
  [false, true].flatMap((bom) => ["s", "\u013a", "\u023a", "\u{10000}"].map((prefix) => [
    `UTF-16${bigEndian ? "BE" : "LE"} ${bom ? "BOM" : "no BOM"} U+${prefix.codePointAt(0)!.toString(16)}`,
    utf16(`${bom ? "\ufeff" : ""}<?xml version="1.0" encoding="UTF-16"?><${prefix}:svg xmlns:${prefix}="http://www.w3.org/2000/svg"/>`, bigEndian),
  ] as [string, Buffer])));
for (const bigEndian of [false, true]) {
  encodedSvgCases.push([
    `UTF-16${bigEndian ? "BE" : "LE"} leading whitespace without declaration/BOM`,
    utf16(' \r\n\t<\u013a:svg xmlns:\u013a="http://www.w3.org/2000/svg"/>', bigEndian),
  ]);
}
encodedSvgCases.push(["UTF-8 BOM Unicode prefix", Buffer.from('\ufeff<\u013a:svg xmlns:\u013a="http://www.w3.org/2000/svg"/>')]);

function utf32(bigEndian: boolean, bom: boolean): Buffer {
  const xml = `${bom ? "\ufeff" : ""}<\u013a:svg xmlns:\u013a="http://www.w3.org/2000/svg"/>`;
  const bytes = Buffer.alloc([...xml].length * 4);
  [...xml].forEach((char, index) => {
    if (bigEndian) bytes.writeUInt32BE(char.codePointAt(0)!, index * 4);
    else bytes.writeUInt32LE(char.codePointAt(0)!, index * 4);
  });
  return bytes;
}

export const ambiguousXmlCases: [string, Buffer][] = [
  ...[false, true].flatMap((be) => [false, true].map((bom) => [
    `unsupported UTF-32${be ? "BE" : "LE"} ${bom ? "BOM" : "no BOM"}`, utf32(be, bom),
  ] as [string, Buffer])),
  ["unsupported declared encoding", Buffer.from('<?xml version="1.0" encoding="UTF-7"?><image/>')],
  ["UTF-8 declaration with UTF-16 bytes", utf16('\ufeff<?xml version="1.0" encoding="UTF-8"?><image/>', false)],
  ["UTF-16BE declaration with LE bytes", utf16('\ufeff<?xml version="1.0" encoding="UTF-16BE"?><image/>', false)],
  ["UTF-16 declaration with UTF-8 bytes", Buffer.from('<?xml version="1.0" encoding="UTF-16"?><image/>')],
  ["truncated UTF-16", Buffer.from([0xff, 0xfe, 0x3c])],
  ["invalid UTF-8 XML", Buffer.concat([Buffer.from('<image title="'), Buffer.from([0xff]), Buffer.from('"/>')])],
];

export const svgOtpKey = "synthetic-s4-3-encoding-access-key";
const nonce = "synthetic-s4-3-encoding-opaque-nonce";
export function svgOtpGrant() {
  return {
    id: "s4-3-encoding-grant", chapterId: "s4-3-chapter", memberId: "s4-3-member", purpose: "PROFILE_EDIT",
    nonceHash: hashProfileAccessGrantNonce(nonce), recipientHash: hashProfileAccessGrantRecipient("fixture@company.co.in"),
    expiresAt: new Date(Date.now() + 60000), consumedAt: null,
  };
}
export function svgOtpCookie(): string {
  const cookie = createProfileAccessGrantCookie({ grantId: "s4-3-encoding-grant", nonce, signingKey: svgOtpKey })!;
  return `${cookie.name}=${cookie.value}`;
}
