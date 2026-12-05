import React from 'react';
import { View, StyleSheet } from 'react-native';
import {
  Home,
  Plane,
  Hotel,
  Map,
  Users,
  User,
  Calendar,
  Settings,
  Bell,
  ChevronRight,
  ArrowRight,
  ArrowLeft,
  Search,
  MessageCircle,
  MapPin,
  Plus,
  Heart,
  Bookmark,
  Send,
  Camera,
  Flame,
  MoreHorizontal,
  ShieldCheck,
  X,
} from 'lucide-react-native';

const ICON_COMPONENTS = {
  home: Home,
  plane: Plane,
  hotel: Hotel,
  map: Map,
  users: Users,
  user: User,
  calendar: Calendar,
  settings: Settings,
  bell: Bell,
  'chevron-right': ChevronRight,
  'arrow-right': ArrowRight,
  'arrow-left': ArrowLeft,
  search: Search,
  'message-circle': MessageCircle,
  'map-pin': MapPin,
  plus: Plus,
  heart: Heart,
  bookmark: Bookmark,
  send: Send,
  camera: Camera,
  flame: Flame,
  'more-horizontal': MoreHorizontal,
  'shield-check': ShieldCheck,
  x: X,
};

export default function LucideIcon({
  name = 'home',
  size = 20,
  color = '#0F172A',
  strokeWidth = 2.2,
  style,
}) {
  const IconComponent = ICON_COMPONENTS[name] || Home;

  return (
    <View testID={`lucide-icon-${name}`} style={[styles.container, style]}>
      <IconComponent
        size={size}
        color={color}
        strokeWidth={strokeWidth}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
