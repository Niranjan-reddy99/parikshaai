import {
  Award, CalendarDays, ChartColumn, Flag, Globe, HandCoins, IndianRupee, Landmark, Leaf, MapPin, Rocket, Scale, Shield, Trophy,
  type LucideIcon,
} from 'lucide-react';

/** Story categories of the daily current affairs, with their names, icon and colour.
 *  Shared by the Current Affairs page and the public website. */
export interface CaCategory { en: string; te: string; Icon: LucideIcon; tone: string }

export const CATEGORY: Record<string, CaCategory> = {
  'andhra-pradesh': { en: 'Andhra Pradesh', te: 'ఆంధ్రప్రదేశ్', Icon: MapPin, tone: 'teal' },
  telangana: { en: 'Telangana', te: 'తెలంగాణ', Icon: MapPin, tone: 'coral' },
  national: { en: 'National', te: 'జాతీయం', Icon: Flag, tone: 'sky' },
  polity: { en: 'Polity & Governance', te: 'రాజ్యాంగం & పాలన', Icon: Scale, tone: 'violet' },
  schemes: { en: 'Schemes', te: 'పథకాలు', Icon: HandCoins, tone: 'green' },
  economy: { en: 'Economy & Banking', te: 'ఆర్థిక వ్యవస్థ', Icon: IndianRupee, tone: 'amber' },
  international: { en: 'International', te: 'అంతర్జాతీయం', Icon: Globe, tone: 'sky' },
  science: { en: 'Science & Tech', te: 'సైన్స్ & టెక్నాలజీ', Icon: Rocket, tone: 'violet' },
  environment: { en: 'Environment', te: 'పర్యావరణం', Icon: Leaf, tone: 'green' },
  defence: { en: 'Defence', te: 'రక్షణ', Icon: Shield, tone: 'slate' },
  awards: { en: 'Awards & People', te: 'అవార్డులు & వ్యక్తులు', Icon: Award, tone: 'amber' },
  sports: { en: 'Sports', te: 'క్రీడలు', Icon: Trophy, tone: 'coral' },
  reports: { en: 'Reports & Indices', te: 'నివేదికలు & సూచీలు', Icon: ChartColumn, tone: 'teal' },
  days: { en: 'Important Days', te: 'ముఖ్య దినోత్సవాలు', Icon: CalendarDays, tone: 'violet' },
};
export const FALLBACK_CATEGORY: CaCategory = { en: 'Current affairs', te: 'కరెంట్ అఫైర్స్', Icon: Landmark, tone: 'slate' };
