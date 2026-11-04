import { randomInt } from "node:crypto";
import { CODE_ALPHABET, CODE_BODY_LENGTH } from "./code-format";

export * from "./code-format";

export function generateCodeBody(): string {
  let s = "";
  for (let i = 0; i < CODE_BODY_LENGTH; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function generateCode(prefix: string): string {
  return prefix + generateCodeBody();
}
