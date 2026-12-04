export const API_URL = "https://bookworm-app-tmhv.onrender.com/api";

// Socket.io lives on the server root (no /api prefix)
export const SOCKET_URL = API_URL.replace(/\/api$/, "");
