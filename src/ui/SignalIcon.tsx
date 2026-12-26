import {
  BatteryLow,
  CloudRain,
  Coffee,
  HandHelping,
  MessageCircle,
  Phone,
} from 'lucide-react';
import type { SignalIconName } from '../data/prompts';

interface SignalIconProps {
  name?: SignalIconName;
  className?: string;
}

export function SignalIcon({ name, className = 'w-5 h-5' }: SignalIconProps) {
  switch (name) {
    case 'hand-helping':
      return <HandHelping className={className} />;
    case 'cloud-rain':
      return <CloudRain className={className} />;
    case 'battery-low':
      return <BatteryLow className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'phone':
      return <Phone className={className} />;
    case 'message-circle':
    default:
      return <MessageCircle className={className} />;
  }
}
