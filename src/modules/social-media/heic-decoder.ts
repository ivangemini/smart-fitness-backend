import decodeHeic from 'heic-decode';

import type { HeicDecoder } from './image-validator.js';

export const decodeHeicImage: HeicDecoder = async (buffer) => {
  const decoded = await decodeHeic({ buffer });
  return {
    width: decoded.width,
    height: decoded.height,
    data: decoded.data,
  };
};
