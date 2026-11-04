import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  codeLink,
  formatCode,
  formatCodeInput,
  generateCode,
  generateCodeBody,
  normalizeCode,
} from "@/lib/codes";

describe("code alphabet", () => {
  it("has 31 unambiguous characters", () => {
    expect(CODE_ALPHABET).toHaveLength(31);
    for (const bad of ["0", "O", "1", "I", "L"]) expect(CODE_ALPHABET).not.toContain(bad);
    expect(new Set(CODE_ALPHABET).size).toBe(31);
  });
});

describe("generateCode", () => {
  it("uses only the alphabet and is prefix + 6 characters", () => {
    for (let i = 0; i < 2000; i++) {
      const body = generateCodeBody();
      expect(body).toHaveLength(6);
      for (const ch of body) expect(CODE_ALPHABET).toContain(ch);
    }
    expect(generateCode("LM")).toMatch(/^LM[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
  });

  it("is effectively unique", () => {
    const set = new Set(Array.from({ length: 20000 }, () => generateCode("LM")));
    // ~887M combinations: collisions in 20k draws are possible but extremely rare.
    expect(set.size).toBeGreaterThan(19990);
  });
});

describe("normalizeCode", () => {
  it.each([
    ["LM7K4Q9X", "LM7K4Q9X"],
    ["lm-7k4-q9x", "LM7K4Q9X"],
    ["  LM 7K4 Q9X ", "LM7K4Q9X"],
    ["LM–7K4–Q9X", "LM7K4Q9X"], // en dashes from autocorrect
    ["7k4q9x", "LM7K4Q9X"], // body only: prefix added
    ["XY7K4Q9X", "XY7K4Q9X"], // other (older) prefix kept
  ])("%s → %s", (input, out) => {
    expect(normalizeCode(input, "LM")).toBe(out);
  });

  it.each(["", "LM", "LM7K4Q9", "LM7K4Q9XX", "LM0K4Q9X", "LM1K4Q9X", "LMOK4Q9X", "12345678", "LM7K4-Q9!"])(
    "rejects %s",
    (input) => {
      expect(normalizeCode(input, "LM")).toBeNull();
    },
  );
});

describe("formatting", () => {
  it("formats stored codes for display", () => {
    expect(formatCode("LM7K4Q9X")).toBe("LM-7K4-Q9X");
  });

  it("formats while typing", () => {
    expect(formatCodeInput("l", "LM")).toBe("L");
    expect(formatCodeInput("lm", "LM")).toBe("LM");
    expect(formatCodeInput("lm7k", "LM")).toBe("LM-7K");
    expect(formatCodeInput("lm7k4q", "LM")).toBe("LM-7K4-Q");
    expect(formatCodeInput("LM-7K4-Q9X", "LM")).toBe("LM-7K4-Q9X");
    expect(formatCodeInput("7K4Q9X", "LM")).toBe("LM-7K4-Q9X");
    expect(formatCodeInput("LM7K4Q9X123", "LM")).toBe("LM-7K4-Q9X");
  });

  it("builds slip links", () => {
    expect(codeLink("https://x.app/", "LM7K4Q9X")).toBe("https://x.app/vote?c=LM7K4Q9X");
  });
});
