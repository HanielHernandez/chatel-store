import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  displayName,
  imageObjectKey,
  inspectImage,
  maxImageBytes,
} from "../src/modules/uploads/images.ts";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);
const webp = new Uint8Array(12);
webp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

describe("store image uploads", () => {
  it("recognizes jpeg, png, and webp from the file contents", () => {
    assert.deepEqual(inspectImage(jpeg), {
      contentType: "image/jpeg",
      extension: "jpg",
    });
    assert.equal(inspectImage(png)?.extension, "png");
    assert.equal(inspectImage(webp)?.contentType, "image/webp");
    assert.equal(inspectImage(Uint8Array.from([0x3c, 0x68, 0x74, 0x6d])), null);
  });

  it("builds a storage name that ignores the uploaded filename", () => {
    assert.equal(
      imageObjectKey("logo", "png", "11111111-1111-1111-1111-111111111111"),
      "stores/logos/11111111-1111-1111-1111-111111111111.png",
    );
    assert.equal(
      imageObjectKey("cover", "jpg", "22222222-2222-2222-2222-222222222222"),
      "stores/covers/22222222-2222-2222-2222-222222222222.jpg",
    );
    assert.equal(maxImageBytes, 5 * 1024 * 1024);
  });

  it("keeps only the file name, without folders or control characters", () => {
    assert.equal(displayName("Menú café.jpg"), "Menú café.jpg");
    assert.equal(displayName("C:\\fotos\\pan.png"), "pan.png");
    assert.equal(displayName("../../etc/x.webp"), "x.webp");
    assert.equal(displayName("a\u0000b\n.jpg"), "ab.jpg");
    assert.equal(displayName("   "), null);
    assert.equal(displayName("x".repeat(300)).length, 255);
  });
});
