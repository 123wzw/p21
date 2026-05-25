use wasm_bindgen::prelude::*;
use aes::Aes256;
use ctr::{Ctr128BE, cipher::{KeyIvInit, StreamCipher}};
use sha2::{Sha256, Digest};
use rand::RngCore;

type Aes256Ctr = Ctr128BE<Aes256>;

fn u32_to_bytes(len: u32) -> [u8; 4] {
    [
        (len >> 24) as u8,
        (len >> 16) as u8,
        (len >> 8) as u8,
        len as u8,
    ]
}

fn bytes_to_u32(bytes: &[u8]) -> u32 {
    ((bytes[0] as u32) << 24)
        | ((bytes[1] as u32) << 16)
        | ((bytes[2] as u32) << 8)
        | (bytes[3] as u32)
}

fn usable_rgb_bytes(rgba_len: usize) -> usize {
    (rgba_len / 4) * 3
}

fn rgb_index(rgba_len: usize, bit_pos: usize) -> usize {
    let pixel = bit_pos / 3;
    let channel = bit_pos % 3;
    let idx = pixel * 4 + channel;
    debug_assert!(idx < rgba_len, "bit_pos {} out of range for rgba_len {}", bit_pos, rgba_len);
    idx
}

fn derive_key(password: &str) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(password.as_bytes());
    let result = hasher.finalize();
    let mut key = [0u8; 32];
    key.copy_from_slice(&result);
    key
}

fn encrypt_message(plaintext: &[u8], password: &str) -> Result<Vec<u8>, JsValue> {
    let key = derive_key(password);
    let mut iv = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut iv);

    let mut cipher = Aes256Ctr::new(key.as_slice().into(), iv.as_slice().into());

    let mut ciphertext = plaintext.to_vec();
    cipher.apply_keystream(&mut ciphertext);

    let mut out = Vec::with_capacity(16 + ciphertext.len());
    out.extend_from_slice(&iv);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

fn decrypt_message(iv_ct: &[u8], password: &str) -> Result<Vec<u8>, JsValue> {
    if iv_ct.len() < 16 {
        return Err(JsValue::from_str("Encrypted data too short"));
    }
    let (iv, ciphertext) = iv_ct.split_at(16);
    let key = derive_key(password);

    let mut cipher = Aes256Ctr::new(key.as_slice().into(), iv.into());
    let mut plaintext = ciphertext.to_vec();
    cipher.apply_keystream(&mut plaintext);
    Ok(plaintext)
}

fn encode_bits_into_pixels(pixels: &mut [u8], payload: &[u8]) -> Result<(), JsValue> {
    let bits_needed = payload.len() * 8;
    let bits_available = usable_rgb_bytes(pixels.len());
    if bits_needed > bits_available {
        return Err(JsValue::from_str(&format!(
            "Payload too large: need {} bits, have {} bits ({} RGB bytes)",
            bits_needed, bits_available, bits_available
        )));
    }

    let mut bit_pos = 0usize;
    for &byte in payload {
        for i in 0..8 {
            let bit = (byte >> (7 - i)) & 1;
            let idx = rgb_index(pixels.len(), bit_pos);
            let pixel_byte = &mut pixels[idx];
            *pixel_byte = (*pixel_byte & 0xFE) | bit;
            bit_pos += 1;
        }
    }
    Ok(())
}

fn decode_bits_from_pixels(pixels: &[u8], byte_count: usize) -> Vec<u8> {
    let mut out = Vec::with_capacity(byte_count);
    for b in 0..byte_count {
        let mut byte = 0u8;
        for i in 0..8 {
            let bit_pos = b * 8 + i;
            let idx = rgb_index(pixels.len(), bit_pos);
            let bit = pixels[idx] & 1;
            byte = (byte << 1) | bit;
        }
        out.push(byte);
    }
    out
}

#[wasm_bindgen]
pub fn hide_message(mut pixels: Vec<u8>, message: &str, password: &str) -> Result<Vec<u8>, JsValue> {
    let payload_data = if password.is_empty() {
        message.as_bytes().to_vec()
    } else {
        encrypt_message(message.as_bytes(), password)?
    };

    let len_bytes = u32_to_bytes(payload_data.len() as u32);
    let total_payload = len_bytes.len() + payload_data.len();
    let bits_needed = total_payload * 8;
    let bits_available = usable_rgb_bytes(pixels.len());
    if bits_needed > bits_available {
        return Err(JsValue::from_str(&format!(
            "Image too small: need {} bits, have {} bits ({} RGB bytes)",
            bits_needed,
            bits_available,
            bits_available
        )));
    }

    let mut combined = Vec::with_capacity(total_payload);
    combined.extend_from_slice(&len_bytes);
    combined.extend_from_slice(&payload_data);

    encode_bits_into_pixels(&mut pixels, &combined)?;
    Ok(pixels)
}

#[wasm_bindgen]
pub fn reveal_message(pixels: &[u8], password: &str) -> Result<String, JsValue> {
    if usable_rgb_bytes(pixels.len()) < 32 {
        return Err(JsValue::from_str("Image too small to contain any message"));
    }
    let len_bytes = decode_bits_from_pixels(pixels, 4);
    let payload_len = bytes_to_u32(&len_bytes) as usize;

    let bits_required = (4 + payload_len) * 8;
    let bits_available = usable_rgb_bytes(pixels.len());
    if bits_required > bits_available {
        return Err(JsValue::from_str("Message length exceeds image capacity"));
    }

    let all_bytes = decode_bits_from_pixels(pixels, 4 + payload_len);
    let payload_data = &all_bytes[4..];

    let plaintext = if password.is_empty() {
        payload_data.to_vec()
    } else {
        decrypt_message(payload_data, password)?
    };

    String::from_utf8(plaintext).map_err(|e| JsValue::from_str(&format!("Invalid UTF-8: {}", e)))
}
