# Build and test

Use Windows x64, .NET 10 SDK, Microsoft Edge WebView2 Runtime, Node.js 24.22.1 or a newer 24.x release and npm. Run from the repository root.

~~~powershell
npm ci
npm run desktop
npm test
.\build\Defter\Defter.exe
~~~

The publish command bundles the frontend and .NET runtime in build/Defter. Distribute the whole folder. The editor integration test uses Microsoft Edge and a temporary preview server. The installed app needs neither Node nor a server.
