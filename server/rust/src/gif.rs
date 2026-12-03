//! Byte-for-byte behavioral port of gifUtils.js: incomplete GIFs have 0 frames.
pub fn count_gif_frames(bytes: &[u8]) -> usize {
    if bytes.len() < 13 || (&bytes[..6] != b"GIF87a" && &bytes[..6] != b"GIF89a") {
        return 0;
    }
    let mut offset = 13 + color_table_len(bytes[10]);
    if offset > bytes.len() { return 0; }
    let mut frames = 0;
    while offset < bytes.len() {
        match bytes[offset] {
            0x3b => return frames,
            0x21 => {
                if offset + 2 > bytes.len() { return 0; }
                offset += 2;
                if skip_blocks(bytes, &mut offset).is_none() { return 0; }
            }
            0x2c => {
                if offset + 10 > bytes.len() { return 0; }
                let packed = bytes[offset + 9];
                offset += 10 + color_table_len(packed);
                if offset >= bytes.len() { return 0; }
                offset += 1; // LZW minimum code size
                match skip_blocks(bytes, &mut offset) {
                    Some(true) => frames += 1,
                    _ => return 0,
                }
            }
            _ => return 0,
        }
    }
    0
}
fn color_table_len(packed: u8) -> usize {
    if packed & 0x80 != 0 { 3 * (1usize << ((packed & 7) + 1)) } else { 0 }
}
fn skip_blocks(bytes: &[u8], offset: &mut usize) -> Option<bool> {
    let mut data = false;
    while *offset < bytes.len() {
        let size = bytes[*offset] as usize;
        *offset += 1;
        if size == 0 { return Some(data); }
        data = true;
        *offset += size;
        if *offset > bytes.len() { return None; }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn complete_frames_and_truncation() {
        let mut gif = b"GIF89a\x01\x00\x01\x00\x00\x00\x00".to_vec();
        let frame = [0x2c,0,0,0,0,1,0,1,0,0,2,1,0,0];
        gif.extend(frame); gif.extend(frame); gif.push(0x3b);
        assert_eq!(count_gif_frames(&gif), 2);
        for end in 0..gif.len() { assert_eq!(count_gif_frames(&gif[..end]), 0); }
        assert_eq!(count_gif_frames(b"not a gif"), 0);
    }
}
