export type PasswordResetDeliveryRequest = {
  email: string;
  token: string;
  expiresAt: Date;
};

export type PasswordResetDelivery = {
  enabled: boolean;
  send(request: PasswordResetDeliveryRequest): Promise<void>;
};

export const disabledPasswordResetDelivery: PasswordResetDelivery = {
  enabled: false,
  async send() {},
};
