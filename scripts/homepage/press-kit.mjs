import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crc32 } from "node:zlib";

// PNGs are already compressed. Store them in a deterministic ZIP32 without
// duplicating the exports in Git or requiring an OS-specific ZIP tool.
export async function buildPressKit(root, language) {
  const directory = path.join(root, "exports", language);
  const files = (await readdir(directory)).filter((name) => name.endsWith(".png")).sort();
  const data = [], index = [];
  let offset = 0;
  for (const name of files) {
    const image = await readFile(path.join(directory, name));
    const filename = Buffer.from(name);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50); // Local file record
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(33, 12); // 1980-01-01
    header.writeUInt32LE(crc32(image), 14);
    header.writeUInt32LE(image.length, 18);
    header.writeUInt32LE(image.length, 22);
    header.writeUInt16LE(filename.length, 26);
    data.push(header, filename, image);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50); // Central directory entry
    entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4);
    entry.writeUInt32LE(offset, 42);
    index.push(entry, filename);
    offset += header.length + filename.length + image.length;
  }
  const central = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  await writeFile(path.join(root, "exports", `postrove-cards-${language}.zip`), Buffer.concat([...data, central, end]));
}
