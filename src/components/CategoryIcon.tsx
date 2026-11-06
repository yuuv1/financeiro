import React from 'react';
import {
  Home,
  ShoppingCart,
  Car,
  Utensils,
  HeartPulse,
  Tv,
  Package,
  Wallet,
  Sparkles,
  SlidersHorizontal,
  ShieldCheck,
  Plane,
  GraduationCap,
  ShoppingBag,
  Gift,
  Wrench,
  Smartphone,
  PiggyBank,
  Tag,
} from 'lucide-react';

interface CategoryIconProps {
  name: string;
  className?: string;
}

export const AVAILABLE_ICONS = [
  { id: 'home', label: 'Moradia' },
  { id: 'shopping-cart', label: 'Mercado' },
  { id: 'car', label: 'Transporte' },
  { id: 'utensils', label: 'Alimentação / Lazer' },
  { id: 'heart-pulse', label: 'Saúde' },
  { id: 'tv', label: 'Assinaturas / TV' },
  { id: 'shopping-bag', label: 'Compras' },
  { id: 'graduation-cap', label: 'Educação' },
  { id: 'smartphone', label: 'Celular / Internet' },
  { id: 'wrench', label: 'Serviços / Manutenção' },
  { id: 'gift', label: 'Presentes' },
  { id: 'wallet', label: 'Salário / Carteira' },
  { id: 'sparkles', label: 'Renda Extra' },
  { id: 'piggy-bank', label: 'Economia' },
  { id: 'shield-check', label: 'Reserva' },
  { id: 'plane', label: 'Viagem' },
  { id: 'package', label: 'Outros' },
];

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  name,
  className = 'w-5 h-5',
}) => {
  switch (name) {
    case 'home':
      return <Home className={className} />;
    case 'shopping-cart':
      return <ShoppingCart className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'utensils':
      return <Utensils className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'tv':
      return <Tv className={className} />;
    case 'package':
      return <Package className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'SlidersHorizontal':
      return <SlidersHorizontal className={className} />;
    case 'shield-check':
      return <ShieldCheck className={className} />;
    case 'plane':
      return <Plane className={className} />;
    case 'graduation-cap':
      return <GraduationCap className={className} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} />;
    case 'gift':
      return <Gift className={className} />;
    case 'wrench':
      return <Wrench className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'piggy-bank':
      return <PiggyBank className={className} />;
    default:
      return <Tag className={className} />;
  }
};
