import { useQuery } from '@tanstack/react-query';
import { fetchApi } from '../lib/api';
import { StoreSettingsDto, STORE_DEFAULTS } from '@nool-and-nila/shared';

export function useStoreSettings() {
  const { data } = useQuery({
    queryKey: ['public-settings'],
    queryFn: async () => {
      try {
        const res = await fetchApi<StoreSettingsDto>('/settings');
        return res.data;
      } catch (err) {
        return null;
      }
    },
    staleTime: 1000 * 30, // 30 seconds
  });

  return {
    settings: data || null,
    whatsappNumber: data?.whatsappNumber || STORE_DEFAULTS.DEFAULT_WHATSAPP_NUMBER,
    storeName: data?.storeName || STORE_DEFAULTS.BRAND_NAME,
    tagline: data?.tagline || STORE_DEFAULTS.TAGLINE,
    supportEmail: data?.supportEmail || '',
    supportPhone: data?.supportPhone || '',
    lowStockThreshold: data?.lowStockThreshold ?? STORE_DEFAULTS.LOW_STOCK_THRESHOLD,
    standardShippingFeePaise: data?.standardShippingFeePaise ?? STORE_DEFAULTS.STANDARD_SHIPPING_PAISE,
    freeShippingThresholdPaise: data?.freeShippingThresholdPaise ?? STORE_DEFAULTS.FREE_SHIPPING_THRESHOLD_PAISE,
  };
}
