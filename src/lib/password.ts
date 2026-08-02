import argon2 from 'argon2';

const options: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export const hashPassword = async (password: string): Promise<string> =>
  argon2.hash(password, options);

export const verifyPassword = async (
  hash: string,
  password: string,
): Promise<boolean> => {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
};
