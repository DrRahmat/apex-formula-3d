// Modular monetization service interface (DISABLED by default until official Android billing/ads SDKs are configured).
// Keeps UI completely decoupled from ad/billing providers.

export interface MonetizationService {
  readonly enabled: boolean;
  showRewardedAd(placement: string): Promise<{ granted: boolean }>;
  purchaseProduct(productId: string): Promise<{ success: boolean; reason?: string }>;
}

export const monetizationService: MonetizationService = {
  enabled: false,
  async showRewardedAd() {
    return { granted: false };
  },
  async purchaseProduct() {
    return { success: false, reason: 'Real-money billing is disabled in this build.' };
  },
};
