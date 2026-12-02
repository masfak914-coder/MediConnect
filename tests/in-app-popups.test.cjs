/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

function load(path, dependencies = {}) {
  const source = readFileSync(join(__dirname, '../src', path), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((id) => dependencies[id] ?? {}, module, module.exports);
  return module.exports;
}

// Exercise the app's hook effects and button handlers without a native runtime.
function hookHarness() {
  const slots = [];
  let index = 0;
  let dirty = false;
  let effects = [];
  const changed = (previous, next) => !previous || previous.some((value, i) => !Object.is(value, next[i]));
  const hooks = {
    useState(initial) {
      const slot = index++;
      slots[slot] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[slot].value, (next) => {
        const previous = slots[slot].value;
        const value = typeof next === 'function' ? next(previous) : next;
        if (!Object.is(previous, value)) dirty = true;
        slots[slot].value = value;
      }];
    },
    useRef(initial) { return slots[index++] ??= { current: initial }; },
    useMemo(compute, deps) {
      const slot = index++;
      if (changed(slots[slot]?.deps, deps)) slots[slot] = { deps, value: compute() };
      return slots[slot].value;
    },
    useCallback(callback, deps) { return hooks.useMemo(() => callback, deps); },
    useEffect(effect, deps) {
      const slot = index++;
      const previous = slots[slot];
      if (changed(previous?.deps, deps)) effects.push(() => {
        previous?.stop?.();
        slots[slot] = { deps, stop: effect() };
      });
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      hooks.useEffect(() => subscribe(() => {}), [subscribe]);
      return getSnapshot();
    },
    createContext: () => ({ Provider: 'Provider' }),
  };
  function render(component) {
    let element;
    do {
      dirty = false;
      index = 0;
      effects = [];
      element = component();
      effects.forEach((apply) => apply());
    } while (dirty);
    return element;
  }
  return { hooks, render, unmount: () => slots.forEach(({ stop }) => stop?.()) };
}

const jsx = (type, props) => ({ type, props });
const jsxRuntime = { jsx, jsxs: jsx };
const theme = { Colors: {}, Radius: {}, Spacing: {} };
const nativeViews = { View: 'View', Text: 'Text', StyleSheet: { create: (styles) => styles } };
const user = { uid: 'patient' };

function find(element, condition) {
  if (Array.isArray(element)) return element.map((child) => find(child, condition)).find(Boolean);
  if (!element || typeof element !== 'object') return;
  return condition(element) ? element : find(element.props?.children, condition);
}

function setupPopups() {
  const react = hookHarness();
  const listeners = new Set();
  const routes = [];
  let segments = ['(tabs)', '(profile)', 'profile'];
  const appState = {
    currentState: 'active',
    addEventListener: (_event, callback) => {
      listeners.add(callback);
      return { remove: () => listeners.delete(callback) };
    },
    change(state) {
      this.currentState = state;
      listeners.forEach((callback) => callback(state));
    },
  };
  const { InAppPopupProvider } = load('components/InAppPopups.tsx', {
    react: react.hooks, 'react/jsx-runtime': jsxRuntime,
    'expo-router': {
      useSegments: () => segments,
      router: {
        navigate: (route) => { routes.push({ method: 'navigate', route }); segments = ['(tabs)', 'alerts']; },
        dismissTo: (route) => { routes.push({ method: 'dismissTo', route }); segments = ['(tabs)', 'alerts']; },
      },
    },
    'react-native': { ...nativeViews, AppState: appState },
    '@/constants/theme': theme,
    '@/firebase/config': { firebaseAuth: { currentUser: user } },
  });
  function render() { return react.render(() => InAppPopupProvider({})); }
  const popup = () => find(render(), (element) => Boolean(element.props?.popup))?.props;
  return {
    appState, routes, setSegments: (next) => { segments = next; }, actions: () => render().props.value,
    visible: () => popup()?.popup, getPress: () => popup()?.onPress,
    unmount: react.unmount,
  };
}

test('the Profile preference drives one local popup at five and ten minutes, with a fresh countdown on return', async ({ mock }) => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const ui = setupPopups();
  const react = hookHarness();
  const preference = new Map();
  const { useHealthReminders } = load('hooks/useHealthReminders.ts', {
    react: react.hooks, 'react-native': { AppState: ui.appState },
    '@react-native-async-storage/async-storage': {
      getItem: async (key) => preference.get(key),
      setItem: async (key, value) => { preference.set(key, value); },
    },
    '@/components/InAppPopups': { useInAppPopups: ui.actions },
    '@/services/healthReminders': load('services/healthReminders.ts'),
  });
  const reminders = () => react.render(() => useHealthReminders(user.uid));
  reminders();
  await Promise.resolve();
  await reminders().changeEnabled(true);
  assert.equal(reminders().enabled, true);
  mock.timers.tick(299_999);
  assert.equal(ui.visible(), undefined);
  mock.timers.tick(1);
  assert.deepEqual(ui.visible(), {
    id: 'health-reminder',
    title: 'MediConnect – Health Reminder',
    message: 'Stay hydrated! Remember to drink enough water.',
  });
  mock.timers.tick(3_999);
  assert.ok(ui.visible());
  mock.timers.tick(1);
  assert.equal(ui.visible(), undefined);
  // App state refreshes or screen rerenders must not restart the interval.
  reminders();
  ui.appState.change('active');
  mock.timers.tick(296_000);
  assert.equal(ui.visible()?.id, 'health-reminder');

  ui.appState.change('background');
  mock.timers.tick(600_000);
  assert.equal(ui.visible(), undefined);
  ui.appState.change('active');
  mock.timers.tick(299_999);
  assert.equal(ui.visible(), undefined);
  mock.timers.tick(1);
  assert.equal(ui.visible()?.id, 'health-reminder');
  await reminders().changeEnabled(false);
  assert.equal(reminders().enabled, false);
  assert.equal(ui.visible(), undefined);
  mock.timers.tick(600_000);
  assert.equal(ui.visible(), undefined);
  assert.deepEqual([...preference.values()], ['false']);
  react.unmount();
  ui.unmount();
});

test('booking popups take priority, are owner-scoped, and disappear after four seconds without repeating', ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const ui = setupPopups();
  const actions = ui.actions();
  const booking = { id: 'appointment:1', title: 'Appointment Booked Successfully!', message: 'Dr. Fixture · 3 Dec 2026 at 10:30' };
  actions.showHealthReminder();
  assert.equal(ui.visible()?.id, 'health-reminder');
  actions.showBookingPopup(booking, 'other-patient');
  assert.equal(ui.visible()?.id, 'health-reminder');
  actions.showBookingPopup(booking, user.uid);
  assert.deepEqual(ui.visible(), booking);
  actions.showBookingPopup(booking, user.uid);
  mock.timers.tick(3_999);
  assert.deepEqual(ui.visible(), booking);
  mock.timers.tick(1);
  assert.equal(ui.visible(), undefined);
  actions.showBookingPopup(booking, user.uid);
  assert.equal(ui.visible(), undefined);
  ui.unmount();
});

const date = '2026-12-03';
const time = '10:30';
const formattedDate = '3 Dec 2026';
const ready = { status: 'ready' };
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('health, appointment and service popups dismiss on tap and use the existing Alerts route once', ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const ui = setupPopups();
  const showPopups = [
    { segments: ['(tabs)', '(profile)', 'profile'], method: 'navigate', show: () => ui.actions().showHealthReminder() },
    { segments: ['booking', 'confirmed'], method: 'dismissTo', show: () => ui.actions().showBookingPopup({
      id: 'appointment:tap', title: 'Appointment Booked Successfully!', message: 'Dr. Fixture',
    }, user.uid) },
    { segments: ['(tabs)', '(bookings)', 'booking', 'service'], method: 'navigate', show: () => ui.actions().showBookingPopup({
      id: 'service:tap', title: 'Booking Request Submitted', message: 'Fixture lab',
    }, user.uid) },
  ];
  showPopups.forEach(({ segments, method, show }, index) => {
    ui.setSegments(segments);
    show();
    const press = ui.getPress();
    assert.equal(typeof press, 'function');
    press();
    press();
    assert.equal(ui.visible(), undefined);
    assert.equal(ui.routes.length, index + 1);
    assert.deepEqual(ui.routes.at(-1), { method, route: '/alerts' });
    assert.equal(ui.actions().alertsOpenedFromPopup, true);
    ui.actions().clearPopupAlertsOrigin();
    assert.equal(ui.actions().alertsOpenedFromPopup, false);
  });

  ui.actions().showHealthReminder();
  ui.getPress()();
  assert.equal(ui.visible(), undefined);
  assert.equal(ui.routes.length, 3);
  assert.equal(ui.actions().alertsOpenedFromPopup, false);
  ui.unmount();
});

test('Alerts shows a back arrow after a popup tap and resets on leaving the tab', () => {
  const react = hookHarness();
  const ui = setupPopups();
  const { NotificationsPage } = load('components/Pages.tsx', {
    react: react.hooks, 'react/jsx-runtime': jsxRuntime, 'react-native': nativeViews,
    'expo-router': { useFocusEffect: (effect) => react.hooks.useEffect(effect, [effect]) },
    '@/components/InAppPopups': { useInAppPopups: ui.actions },
    '@/components/ScreenContainer': { ScreenContainer: 'ScreenContainer' },
    '@/constants/theme': theme,
    '@/contexts/AppContext': { useApp: () => ({ notifications: [], reads: { notifications: 'ready' } }) },
  });
  const header = () => react.render(NotificationsPage).props;
  assert.equal(header().backTo, undefined);
  ui.actions().showHealthReminder();
  ui.getPress()();
  assert.equal(header().backTo, '/(tabs)/(home)');
  react.unmount();
  assert.equal(ui.actions().alertsOpenedFromPopup, false);
  ui.unmount();
});

test('Alerts binds the Delete action to only the selected notification', async () => {
  const react = hookHarness();
  const requested = [];
  const { NotificationsPage } = load('components/Pages.tsx', {
    react: react.hooks, 'react/jsx-runtime': jsxRuntime, 'react-native': nativeViews,
    'expo-router': { useFocusEffect: () => {} },
    '@/components/InAppPopups': { useInAppPopups: () => ({}) },
    '@/components/ScreenContainer': { ScreenContainer: 'ScreenContainer' },
    '@/components/SwipeRemove': { SwipeRemove: 'SwipeRemove' },
    '@/constants/theme': theme,
    '@/contexts/AppContext': { useApp: () => ({
      notifications: [{ id: 'alert-1', appointmentId: 'booking-1' }, { id: 'alert-2' }],
      reads: { notifications: 'ready' },
    }) },
    '@/services/notifications': { deleteNotification: async (id) => { requested.push(id); } },
  });
  const action = find(react.render(NotificationsPage), (node) => node.type === 'SwipeRemove');
  assert.equal(action.props.label, 'Delete');
  assert.match(action.props.message, /permanently deletes/);
  assert.deepEqual(requested, []);
  await action.props.onRemove();
  assert.deepEqual(requested, ['alert-1']);
});

test('Expo Router reuses the Alerts tab and Back returns to the last tab', () => {
  const routerBuild = join(dirname(require.resolve('expo-router/package.json')), 'build', 'react-navigation');
  const { TabRouter } = require(join(routerBuild, 'routers', 'TabRouter.js'));
  const { createInitialState } = require(join(routerBuild, 'core', 'createInitialState.js'));
  const { default: TabsLayout } = load('app/(tabs)/_layout.tsx', {
    'expo-router': { Tabs: { Screen: 'Tab' } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    'react/jsx-runtime': jsxRuntime, '@/constants/theme': theme,
  });
  const { backBehavior, children } = TabsLayout().props;
  const routeNames = children.map((screen) => screen.props.name);
  assert.equal(routeNames.length, 5);
  const options = { routeNames, routeGetIdList: {}, routeParamList: {} };
  const router = TabRouter({ backBehavior });
  let state = createInitialState({ routeNames, parentChain: [] });
  for (const name of ['(bookings)', 'alerts', 'alerts']) {
    state = router.getStateForAction(state, { type: 'NAVIGATE', payload: { name } }, options).state;
  }
  assert.equal(state.routes.filter((route) => route.name === 'alerts').length, 1);
  state = router.getStateForAction(state, { type: 'GO_BACK' }, options).state;
  assert.equal(state.routes[state.index].name, '(bookings)');
});

test('the right-swipe action keeps the card on cancel or Firestore failure and removes it after success', async () => {
  const react = hookHarness();
  const component = {
    react: react.hooks, 'react/jsx-runtime': jsxRuntime,
    'react-native': { ...nativeViews, Modal: 'Modal', Pressable: 'Pressable', Platform: { OS: 'android' } },
    'react-native-gesture-handler/ReanimatedSwipeable': 'Swipeable',
    '@/components/AppButton': { AppButton: 'AppButton' },
    '@/components/AppIcon': { AppIcon: 'AppIcon' },
    '@/constants/theme': theme,
    '@/services/firestoreRead': load('services/firestoreRead.ts'),
  };
  const { SwipeRemove } = load('components/SwipeRemove.tsx', component);
  let removed = 0;
  let failure;
  const props = { label: 'Delete', onRemove: async () => {
    if (failure) throw Object.assign(new Error('Firestore failure'), { code: failure });
    removed++;
  }, children: jsx('Card', {}) };
  const view = () => react.render(() => SwipeRemove(props));
  const modal = () => find(view(), (node) => node.type === 'Modal');
  const swipe = find(view(), (node) => node.type === 'Swipeable');
  const reveal = swipe.props.renderLeftActions();
  assert.equal(swipe.props.renderRightActions, undefined);
  assert.equal(find(reveal, (node) => node.type === 'AppIcon').props.name, 'trash');
  assert.equal(modal().props.visible, false);
  reveal.props.onPress();
  assert.equal(modal().props.visible, true);
  find(modal(), (node) => node.props?.children === 'Cancel').props.onPress();
  assert.equal(modal().props.visible, false);
  assert.equal(removed, 0);
  assert.ok(find(view(), (node) => node.type === 'Card'));
  const cardActions = find(view(), (node) => node.props?.accessibilityActions);
  assert.deepEqual(cardActions.props.accessibilityActions, [{ name: 'remove', label: 'Delete' }]);
  cardActions.props.onAccessibilityAction({ nativeEvent: { actionName: 'remove' } });
  const confirm = () => find(modal(), (node) => node.type === 'AppButton' && node.props.children === 'Delete').props.onPress();
  for (const [code, expected] of [['firestore/permission-denied', /Firestore denied this removal/], ['unavailable', /Check your connection/]]) {
    failure = code;
    confirm();
    await flush();
    assert.equal(modal().props.visible, true);
    assert.match(find(modal(), (node) => node.props?.accessibilityRole === 'alert').props.children, expected);
    assert.ok(find(view(), (node) => node.type === 'Card'));
    assert.equal(removed, 0);
  }
  failure = undefined;
  confirm();
  await flush();
  assert.equal(removed, 1);
  assert.equal(view(), null);

  const web = hookHarness();
  const webDeps = { ...component, react: web.hooks,
    'react-native': { ...component['react-native'], Platform: { OS: 'web' } } };
  const WebSwipeRemove = load('components/SwipeRemove.tsx', webDeps).SwipeRemove;
  const webView = () => web.render(() => WebSwipeRemove({ ...props, label: 'Remove from History' }));
  assert.equal(find(webView(), (node) => node.type === 'Swipeable'), undefined);
  find(webView(), (node) => node.type === 'Pressable').props.onPress();
  assert.equal(find(webView(), (node) => node.type === 'Modal').props.visible, true);
  assert.equal(removed, 1);
});

test('history only offers removal for eligible previous appointments and keeps upcoming bookings visible', () => {
  const react = hookHarness();
  const upcoming = { id: 'upcoming', startsAt: 200, status: 'Confirmed', hiddenFromHistoryAt: 'previous marker' };
  const active = { id: 'active', startsAt: 90, endsAt: 110, status: 'Confirmed' };
  const past = { id: 'past', startsAt: 10, endsAt: 20, status: 'Confirmed' };
  const hidden = { ...past, id: 'hidden', hiddenFromHistoryAt: 'marker' };
  const { AppointmentsPage } = load('components/Pages.tsx', {
    react: react.hooks, 'react/jsx-runtime': jsxRuntime, 'react-native': nativeViews,
    'expo-router': { useLocalSearchParams: () => ({}) },
    '@/components/SwipeRemove': { SwipeRemove: 'SwipeRemove' },
    '@/components/AppointmentCard': { AppointmentCard: 'AppointmentCard' },
    '@/components/ScreenContainer': { ScreenContainer: 'ScreenContainer' },
    '@/constants/theme': theme,
    '@/contexts/AppContext': { useApp: () => ({ user, appointments: [upcoming, active, past, hidden], reads: { appointments: 'ready' } }) },
    '@/hooks/useBooking': { useBookingClock: () => 100 },
    '@/hooks/useCatalog': { useDoctors: () => ({ items: [] }) },
    '@/hooks/useServiceBooking': { useServiceBookings: () => ({ bookings: [] }) },
    '@/services/appointments': { appointmentStartsAt: (appointment) => appointment.startsAt,
      canHideAppointmentFromHistory: (appointment, now) => appointment.endsAt <= now },
  });
  const output = react.render(AppointmentsPage);
  const remove = find(output, (node) => node.type === 'SwipeRemove');
  assert.equal(remove.props.label, 'Remove from History');
  assert.equal(remove.props.children.props.appointment, past);
  const card = (item) => find(output, (node) => node.type === 'AppointmentCard' && node.props.appointment === item);
  assert.ok(card(active));
  assert.ok(card(upcoming));
  assert.equal(card(hidden), undefined);
});

function setupBooking({ save, service }) {
  const react = hookHarness();
  const popups = [];
  const routes = [];
  const dependencies = {
    react: react.hooks, 'react/jsx-runtime': jsxRuntime, 'react-native': nativeViews,
    'expo-router': {
      useLocalSearchParams: () => service ? { serviceId: service.id } : { doctorId: 'doctor' },
      useFocusEffect: (callback) => react.hooks.useEffect(callback, [callback]),
      router: {
        dismissTo: (route) => routes.push(route),
        push: (route) => routes.push(route),
        replace: (route) => routes.push(route),
      },
    },
    '@/constants/theme': theme,
    '@/contexts/AppContext': { useApp: () => ({ user, bookAppointment: save }) },
    '@/components/InAppPopups': { useInAppPopups: () => ({ showBookingPopup: (popup) => popups.push(popup) }) },
    '@/components/AppButton': { AppButton: 'AppButton' },
    '@/components/AppointmentCard': { formatDate: () => formattedDate },
    '@/components/ScreenContainer': { ScreenContainer: 'ScreenContainer' },
    '@/components/ServiceBookingCalendar': { ServiceBookingCalendar: 'Calendar' },
    '@/components/ServiceBookingSessionPicker': { ServiceBookingSessionPicker: 'Session' },
    '@/data/bookingSchedule': { supportedConsultationTypes: ['In-person'] },
    '@/data/serviceBookingSchedule': {
      formatServiceBookingDate: () => formattedDate,
      getAvailableServiceBookingSessions: () => [{ session: 'Morning', time }],
    },
    '@/hooks/useBooking': {
      useBookingClock: () => 0,
      usePatientAppointment: () => ready,
      useDoctorAvailability: () => ({ ...ready, date, dates: [date],
        value: [{ id: 'slot', startsAt: 1, time, date, consultationTypes: ['In-person'] }] }),
    },
    '@/hooks/useBookingRequestId': { useBookingRequestId: () => () => 'request-id' },
    '@/hooks/useCatalog': {
      useDoctor: () => ({ item: { id: 'doctor', name: 'Dr. Fixture', fee: 2000 } }),
      useHospital: () => ({}),
      useHealthcareService: () => ({ ...ready, item: service }),
    },
    '@/hooks/useServiceBooking': {
      useServiceBooking: () => ready,
      useServiceBookingSettings: () => ({ ...ready, settings: { active: true, timezone: 'Asia/Colombo' } }),
    },
    '@/services/appointments': { describeBookingFailure: (error) => error.message },
    '@/services/firestoreRead': { describeFirestoreReadError: (error) => ({ code: error.code }) },
    '@/services/serviceBookings': { createServiceBooking: save },
  };
  const Page = service ? load('components/ServiceBookingPage.tsx', dependencies).ServiceBookingPage
    : load('components/Pages.tsx', dependencies).BookingPage;
  const view = () => react.render(Page);
  if (service) {
    find(view(), (node) => node.type === 'Calendar').props.onSelectDate(date);
    find(view(), (node) => node.type === 'Session').props.onSelect('Morning');
  } else {
    find(view(), (node) => node.props?.label === time).props.onPress();
  }
  const button = find(view(), (node) => node.type === 'AppButton' && !node.props.disabled);
  return { submit: button.props.onPress, popups, routes, unmount: react.unmount };
}

test('doctor booking shows the selected details only after the save resolves and still navigates to confirmation', async () => {
  let finish;
  const saved = new Promise((resolve) => { finish = resolve; });
  const booking = setupBooking({ save: () => saved });
  booking.submit();
  assert.deepEqual(booking.popups, []);
  finish('appointment-id');
  await flush();
  assert.deepEqual(booking.popups, [{
    id: 'appointment:appointment-id',
    title: 'Appointment Booked Successfully!',
    message: 'Dr. Fixture · 3 Dec 2026 at 10:30',
  }]);
  assert.deepEqual(booking.routes, ['/bookings', { pathname: '/booking/confirmed', params: { id: 'appointment-id' } }]);
  booking.unmount();
});

test('a failed doctor booking shows no success popup', async () => {
  const booking = setupBooking({ save: async () => { throw Error('Save failed'); } });
  booking.submit();
  await flush();
  assert.deepEqual(booking.popups, []);
  assert.deepEqual(booking.routes, []);
  booking.unmount();
});

test('lab tests and packages show the request wording only after a successful save', async () => {
  for (const category of ['Lab test', 'Health package']) {
    let finish;
    const saved = new Promise((resolve) => { finish = resolve; });
    const booking = setupBooking({ service: { id: 'service', name: 'Fixture service', category, price: 2000 }, save: () => saved });
    booking.submit();
    assert.deepEqual(booking.popups, []);
    finish('request-id');
    await flush();
    assert.deepEqual(booking.popups, [{
      id: 'service:request-id',
      title: 'Booking Request Submitted',
      message: 'Fixture service · 3 Dec 2026 at 10:30. Awaiting provider confirmation.',
    }]);
    booking.unmount();
  }
});
