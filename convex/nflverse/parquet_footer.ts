/** The part of a Parquet footer that describes the data.
 *
 * A footer is one Thrift struct: the schema, the row count and the row-group
 * index first, then whatever key-value metadata the writer attached, which
 * nothing here reads. That last part is unbounded: R's arrow writer stores a
 * serialized copy of the data frame's attributes there, twice, and a release
 * file of a few megabytes has carried sixty megabytes of it. A footer over the
 * size limit is therefore read only as far as its describing fields, from its
 * first bytes, and the rest is never downloaded.
 *
 * Pure: no I/O. Thrift compact protocol, as every Parquet writer emits it. */

/** Field ids of FileMetaData that describe the data: version, schema, num_rows
 * and row_groups. Key-value metadata is field 5. */
const LAST_DATA_FIELD = 4;
const STOP = 0;
const BOOLEAN_TRUE = 1;
const BOOLEAN_FALSE = 2;
const BYTE = 3;
const I16 = 4;
const I32 = 5;
const I64 = 6;
const DOUBLE = 7;
const BINARY = 8;
const LIST = 9;
const SET = 10;
const MAP = 11;
const STRUCT = 12;
/** Deepest nesting a real footer reaches is six; a corrupt one must not recurse. */
const MAX_DEPTH = 32;

/** Rebuild a complete footer (struct, length, magic) from the first bytes of
 * one, keeping the describing fields and dropping everything after them.
 * `SOURCE_METADATA_TOO_LARGE` when those fields do not end inside `prefix`. */
export function dataFooter(prefix: Uint8Array): ArrayBuffer {
  let at = 0;
  const byte = () => {
    if (at >= prefix.length) throw new Error("SOURCE_METADATA_TOO_LARGE");
    return prefix[at++];
  };
  const varint = () => {
    let value = 0;
    for (let shift = 0; shift < 64; shift += 7) {
      const next = byte();
      value += (next & 0x7f) * 2 ** shift;
      if (!(next & 0x80)) return value;
    }
    throw new Error("SOURCE_METADATA_MALFORMED");
  };
  const advance = (bytes: number) => {
    if (!Number.isSafeInteger(bytes) || bytes > prefix.length - at)
      throw new Error("SOURCE_METADATA_TOO_LARGE");
    at += bytes;
  };
  /** A boolean field holds its value in its type; a boolean element is a byte. */
  const skip = (type: number, element: boolean, depth: number): void => {
    if (depth > MAX_DEPTH) throw new Error("SOURCE_METADATA_MALFORMED");
    if (type === BOOLEAN_TRUE || type === BOOLEAN_FALSE) {
      if (element) advance(1);
    } else if (type === BYTE) advance(1);
    else if (type === I16 || type === I32 || type === I64) varint();
    else if (type === DOUBLE) advance(8);
    else if (type === BINARY) advance(varint());
    else if (type === LIST || type === SET) {
      const head = byte();
      const size = head >> 4 === 15 ? varint() : head >> 4;
      for (let i = 0; i < size; i++) skip(head & 0x0f, true, depth + 1);
    } else if (type === MAP) {
      const size = varint();
      if (!size) return;
      const types = byte();
      for (let i = 0; i < size; i++) {
        skip(types >> 4, true, depth + 1);
        skip(types & 0x0f, true, depth + 1);
      }
    } else if (type === STRUCT) {
      for (let head = byte(); head !== STOP; head = byte()) {
        // A long-form header carries the field id as a varint of its own.
        if (!(head >> 4)) varint();
        skip(head & 0x0f, false, depth + 1);
      }
    } else throw new Error("SOURCE_METADATA_MALFORMED");
  };

  let field = 0;
  let end = 0;
  for (;;) {
    end = at;
    const head = byte();
    if (head === STOP) break;
    const delta = head >> 4;
    // Zigzag: the long form states the id itself instead of its distance.
    const stated = delta ? 0 : varint();
    field = delta ? field + delta : (stated >>> 1) ^ -(stated & 1);
    if (field > LAST_DATA_FIELD) break;
    skip(head & 0x0f, false, 0);
  }
  // Field headers are relative to the field before them, so the struct can be
  // closed after any whole field.
  const footer = new Uint8Array(end + 9);
  footer.set(prefix.subarray(0, end));
  footer[end] = STOP;
  new DataView(footer.buffer).setUint32(end + 1, end + 1, true);
  footer.set([0x50, 0x41, 0x52, 0x31], end + 5);
  return footer.buffer;
}
