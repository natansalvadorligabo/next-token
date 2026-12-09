import { describe, expect, it } from "vitest";
import { downloadSizeLabel } from "./download-size";

describe("downloadSizeLabel", () => {
  it("shows sizes under a gigabyte in whole megabytes", () => {
    expect(downloadSizeLabel(293_000_000, "en")).toBe("293 MB");
  });

  it("shows sizes from a gigabyte on in gigabytes with one decimal", () => {
    expect(downloadSizeLabel(1_101_000_000, "en")).toBe("1.1 GB");
  });

  it("writes the decimal the Brazilian way in Portuguese", () => {
    expect(downloadSizeLabel(1_101_000_000, "pt-BR")).toBe("1,1 GB");
  });
});
