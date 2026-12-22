import { describe, expect, it } from "vitest";
import { checkUpload, MAX_UPLOAD_BYTES } from "./upload-rules";

describe("checkUpload", () => {
  it("accepts supported types, whatever the case of the extension", () => {
    expect(checkUpload({ name: "Policy.PDF", size: 10 })).toBeNull();
  });

  it("rejects unsupported, empty and oversized files", () => {
    expect(checkUpload({ name: "run.exe", size: 10 })).toContain("not a supported type");
    expect(checkUpload({ name: "notes.txt", size: 0 })).toContain("empty");
    expect(checkUpload({ name: "big.csv", size: MAX_UPLOAD_BYTES + 1 })).toContain("25 MB");
  });
});
