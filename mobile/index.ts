// Import the dependencies from expo used below.
import { registerRootComponent } from 'expo';

// Import the dependencies from ./App used below.
import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
// Register Vredi as the native root with Expo for Expo Go and native builds.
registerRootComponent(App);
