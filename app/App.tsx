import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { CheckSquare, Compass, MapPin, Receipt, Wallet } from 'lucide-react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { OfflineBanner } from './src/components/OfflineBanner';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { NetworkOutboxProvider } from './src/context/NetworkOutboxContext';
import { ThemeProvider, useAppTheme } from './src/context/ThemeContext';
import { useAppGate } from './src/hooks/useAppGate';
import { ExpensesTab } from './src/screens/ExpensesTab';
import { ForceUpdateScreen } from './src/screens/ForceUpdateScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MapTab } from './src/screens/MapTab';
import { SalaryTab } from './src/screens/SalaryTab';
import { SitesTab } from './src/screens/SitesTab';
import { TodayTab } from './src/screens/TodayTab';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

const Tab = createBottomTabNavigator();

const MainTabs: React.FC = () => {
  const theme = useAppTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.canvas }]} edges={['top']}>
      <OfflineBanner />
      <NavigationContainer>
        <Tab.Navigator
          screenOptions={{
            headerShown: true,
            headerStyle: { backgroundColor: theme.surface },
            headerTintColor: theme.textPrimary,
            headerShadowVisible: false,
            tabBarActiveTintColor: theme.primary,
            tabBarInactiveTintColor: theme.textMuted,
            tabBarStyle: {
              backgroundColor: theme.surface,
              borderTopColor: theme.border,
              height: 62,
              paddingBottom: 8,
              paddingTop: 6,
            },
          }}
        >
          <Tab.Screen
            name="Today"
            component={TodayTab}
            options={{
              title: 'Today',
              tabBarIcon: ({ color, size }) => <CheckSquare size={size} color={color} />,
            }}
          />
          <Tab.Screen
            name="Sites"
            component={SitesTab}
            options={{
              title: 'Sites',
              tabBarIcon: ({ color, size }) => <MapPin size={size} color={color} />,
            }}
          />
          <Tab.Screen
            name="Map"
            component={MapTab}
            options={{
              title: 'Route Map',
              tabBarIcon: ({ color, size }) => <Compass size={size} color={color} />,
            }}
          />
          <Tab.Screen
            name="Salary"
            component={SalaryTab}
            options={{
              title: 'Salary',
              tabBarIcon: ({ color, size }) => <Wallet size={size} color={color} />,
            }}
          />
          <Tab.Screen
            name="Expenses"
            component={ExpensesTab}
            options={{
              title: 'Expenses',
              tabBarIcon: ({ color, size }) => <Receipt size={size} color={color} />,
            }}
          />
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaView>
  );
};

const RootRouter: React.FC = () => {
  const theme = useAppTheme();
  const { status } = useAuth();
  const gate = useAppGate();

  if (gate.requiresUpdate || gate.isMaintenance) {
    return (
      <ForceUpdateScreen
        config={gate.config}
        requiresUpdate={gate.requiresUpdate}
        onRetry={() => gate.refetch()}
      />
    );
  }

  if (status === 'loading') {
    return (
      <View style={[styles.loadingCenter, { backgroundColor: theme.canvas }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <NetworkOutboxProvider isAuthenticated={status === 'authenticated'}>
      {status === 'authenticated' ? <MainTabs /> : <LoginScreen />}
    </NetworkOutboxProvider>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <StatusBar style="auto" />
            <RootRouter />
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  loadingCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
