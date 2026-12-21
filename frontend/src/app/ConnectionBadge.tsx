import {Wifi, WifiOff, type LucideIcon} from 'lucide-react';

import {Badge} from '@/components/ui/badge.tsx';
import {HUB_MODE} from '@/features/hub/token.ts';
import {
  type HealthStatus,
  useHubHealth,
} from '@/features/hub/use-hub-health.ts';

const HEALTH: Record<HealthStatus, {label: string; icon: LucideIcon}> = {
  ok: {label: 'Connected to hub', icon: Wifi},
  error: {label: 'Hub is offline', icon: WifiOff},
  unknown: {label: 'Checking…', icon: Wifi},
};

/** Whether the hub can be reached, or that the data is a demo. */
export function ConnectionBadge() {
  return HUB_MODE ? <HubBadge /> : <IconBadge label="Demo Mode" icon={Wifi} />;
}

function HubBadge() {
  return <IconBadge {...HEALTH[useHubHealth()]} />;
}

/** On a narrow screen only the icon shows. */
function IconBadge({label, icon: Icon}: {label: string; icon: LucideIcon}) {
  return (
    <Badge variant="outline" className="gap-2">
      <Icon className="size-3" />
      <span className="hidden sm:inline">{label}</span>
    </Badge>
  );
}
