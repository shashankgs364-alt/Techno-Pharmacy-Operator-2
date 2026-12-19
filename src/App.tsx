import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bike,
  History,
  Package,
  RefreshCw,
  Truck,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { AvailableScreen } from './components/AvailableScreen';
import { HistoryScreen } from './components/HistoryScreen';
import { LoginScreen } from './components/LoginScreen';
import { MyDeliveriesScreen } from './components/MyDeliveriesScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { RestrictedScreen } from './components/RestrictedScreen';
import { RidersAdminScreen } from './components/RidersAdminScreen';
import { testConnection } from './firebase';
import { useAuthAndRider } from './hooks/useAuthAndRider';
import { useOrders } from './hooks/useOrders';

type TabKey = 'available' | 'deliveries' | 'history' | 'riders' | 'profile';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('available');
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const {
    authReady,
    user,
    riderProfile,
    riderLoading,
    riderError,
    isOwner,
    isApproved,
    refreshAccess,
    logout,
  } = useAuthAndRider();

  const {
    availableOrders,
    activeDeliveries,
    pastDeliveries,
    todayDeliveriesCount,
    todayCashCollected,
    availableLoading,
    myOrdersLoading,
    availableError,
    myOrdersError,
    fallbackOtps,
    retryOrders,
    acceptOrder,
    ensureOrderOtp,
    markOutForDelivery,
    markDelivered,
  } = useOrders(user, isApproved, riderProfile);

  useEffect(() => {
    testConnection().then((err) => {
      if (err) setConnectionError(err);
    });
  }, []);

  if (!authReady || (user && riderLoading)) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mb-4">
          <RefreshCw className="w-6 h-6 animate-spin" />
        </div>
        <p className="text-base font-semibold text-slate-900">
          Loading Techno Pharmacy Rider
        </p>
        <p className="text-sm text-slate-500 mt-1">
          Connecting to live dispatch...
        </p>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen connectionError={connectionError} />;
  }

  if (!isApproved) {
    return (
      <RestrictedScreen
        user={user}
        riderProfile={riderProfile}
        error={riderError || connectionError}
        onRefresh={refreshAccess}
        onSignOut={logout}
      />
    );
  }

  const tabs: {
    key: TabKey;
    label: string;
    icon: typeof Package;
    count?: number;
  }[] = [
    {
      key: 'available',
      label: 'Available',
      icon: Package,
      count: availableOrders.length > 0 ? availableOrders.length : undefined,
    },
    {
      key: 'deliveries',
      label: 'Deliveries',
      icon: Truck,
      count: activeDeliveries.length > 0 ? activeDeliveries.length : undefined,
    },
    {
      key: 'history',
      label: 'History',
      icon: History,
    },
    ...(isOwner
      ? [
          {
            key: 'riders' as TabKey,
            label: 'Riders',
            icon: Users,
          },
        ]
      : []),
    {
      key: 'profile',
      label: 'Profile',
      icon: UserIcon,
    },
  ];

  const resolvedTab: TabKey =
    activeTab === 'riders' && !isOwner ? 'available' : activeTab;

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-slate-900 flex flex-col">
      {/* Compact Sticky Header (48px) */}
      <header className="sticky top-0 z-30 h-12 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4">
        <div className="max-w-5xl mx-auto h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Bike className="w-4 h-4" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 truncate">
              Techno Pharmacy Rider
            </span>
          </div>

          <span className="text-xs font-semibold text-slate-600 whitespace-nowrap shrink-0">
            {riderProfile
              ? riderProfile.online
                ? 'Online'
                : 'Offline'
              : isOwner
              ? 'Owner'
              : ''}
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 pt-5 pb-24">
        {connectionError && (
          <div
            role="alert"
            className="mb-4 rounded-2xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-sm text-red-800"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <span>{connectionError}</span>
          </div>
        )}

        {resolvedTab === 'available' && (
          <AvailableScreen
            orders={availableOrders}
            loading={availableLoading}
            error={availableError}
            onRetry={retryOrders}
            onAcceptOrder={acceptOrder}
            onAcceptedNavigate={() => setActiveTab('deliveries')}
          />
        )}

        {resolvedTab === 'deliveries' && (
          <MyDeliveriesScreen
            orders={activeDeliveries}
            loading={myOrdersLoading}
            error={myOrdersError}
            fallbackOtps={fallbackOtps}
            onRetry={retryOrders}
            onEnsureOrderOtp={ensureOrderOtp}
            onMarkOutForDelivery={markOutForDelivery}
            onMarkDelivered={markDelivered}
          />
        )}

        {resolvedTab === 'history' && (
          <HistoryScreen
            orders={pastDeliveries}
            todayDeliveriesCount={todayDeliveriesCount}
            todayCashCollected={todayCashCollected}
            loading={myOrdersLoading}
            error={myOrdersError}
            onRetry={retryOrders}
          />
        )}

        {resolvedTab === 'riders' && isOwner && <RidersAdminScreen />}

        {resolvedTab === 'profile' && (
          <ProfileScreen
            user={user}
            riderProfile={riderProfile}
            isOwner={isOwner}
            onSignOut={logout}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation (56px + safe area) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div
          className={`max-w-5xl mx-auto grid h-14 ${
            tabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = resolvedTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  isActive
                    ? 'text-emerald-700'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.9} />
                  {typeof tab.count === 'number' && (
                    <span className="ml-1 font-mono-num text-[11px] font-bold text-emerald-700">
                      {tab.count}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
