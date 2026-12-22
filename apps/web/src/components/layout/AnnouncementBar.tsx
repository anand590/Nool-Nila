import {useStoreSettings} from '../../hooks/useStoreSettings';
import {formatInr} from '@nool-and-nila/shared';
import React from 'react';
import { Sparkles } from 'lucide-react';

export const AnnouncementBar: React.FC = () => {
  const {whatsappNumber,freeShippingThresholdPaise}=useStoreSettings();
  return (
    <div className="bg-brand-maroon text-brand-ivory text-xs py-2 px-4 text-center font-medium tracking-wide flex items-center justify-center space-x-2">
      <Sparkles className="w-3.5 h-3.5 text-brand-gold animate-pulse" />
      <span>Complimentary insured shipping across India on orders from {formatInr(freeShippingThresholdPaise)}</span>
      {whatsappNumber && <span className="hidden md:inline">✦ WhatsApp Concierge Available</span>}
    </div>
  );
};
