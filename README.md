# BookWorm

A mobile app where readers share book recommendations and see what the community thinks. Reviews of the same book are grouped together, so one title shows a single card with its average rating and every review underneath.

Built solo as a full-stack project: React Native app, Node/Express API, MongoDB, and Cloudinary for cover images.

## Download

[Download the Android APK](https://expo.dev/accounts/dhruvv-x/projects/bookworm/builds/ab70e461-fa08-449f-a47b-b734b4490527)

Android only. You may need to allow "Install unknown apps" on your phone. The first request after the server has been idle can take up to a minute, so give the app a moment on first launch.

## Features

- Sign up, log in and log out with JWT authentication (token stays after the app is closed)
- Share a book with a title, cover image, star rating and a short review
- Home feed grouped by book, with average rating, review count and a "You reviewed" badge
- Search by title. Word order does not matter, so "potter harry" finds "Harry Potter 1"
- Book detail screen with every review, newest first
- Edit your own review (caption, rating, cover). Edited reviews show an "Edited" label with the date
- Delete your own review from the detail screen or from your profile
- One review per user per book, enforced by a normalized title key and a unique database index
- Remove a wrongly picked image with a cross and choose again
- Pull to refresh, infinite scroll, and multiple colour themes saved on the device

## Comments, @tags and usernames

- Comment on any review, and reply to comments (threaded, like Instagram)
- Tag people with `@username` in a comment or reply. Typing `@` shows suggestions (people in the thread first). Tagged people get a push notification. Replies start by tagging the person you answer
- Usernames: 3-30 characters (letters, numbers, `.` and `_`), always lowercase and unique
- You can change your username only **2 times every 14 days** (profile > tap your username). Signing up does not count as a change
- The first time someone opens the app, an info card explains these rules

### Upgrading an existing database

Run this once so old usernames follow the new rules (lowercase, no spaces):

```bash
cd backend
node src/scripts/backfillUsernames.js          # dry run, only prints
node src/scripts/backfillUsernames.js --apply  # really updates
```

## Tech stack

| Layer | Tools |
|---|---|
| Mobile | React Native, Expo, Expo Router, Zustand, AsyncStorage, expo-image-picker |
| Backend | Node.js, Express 5, Mongoose, JWT, bcryptjs |
| Database | MongoDB Atlas |
| Media | Cloudinary |
| Hosting | Render (API), EAS Build (Android APK) |

## Project structure

```
BOOKWORM-APP
├── backend
│   └── src
│       ├── index.js
│       ├── lib          # db, cloudinary, cron keep-alive, title normalizer
│       ├── middleware   # JWT auth guard
│       ├── models       # User, Book
│       ├── routes       # authRoutes, bookRoutes
│       └── scripts      # one-time titleKey backfill
└── mobile
    └── src
        ├── app
        │   ├── (auth)   # login, signup
        │   ├── (tabs)   # home, create, profile
        │   ├── book     # book detail with all reviews
        │   └── edit     # edit a review
        ├── constants    # API URL, theme colours
        └── store        # auth and theme state
```

## Getting started

### Prerequisites

- Node.js 18 or newer
- A MongoDB Atlas cluster
- A Cloudinary account
- Expo Go on your phone, or an Android emulator

### 1. Backend

```bash
cd backend
npm install
```

Create `backend/.env`:

```
PORT=3000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=a_long_random_string
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

Start the server:

```bash
npm run dev
```

The `.env` file is ignored by git. Never commit it.

### 2. Mobile app

```bash
cd mobile
npm install
```

Open `mobile/src/constants/api.js` and point `API_URL` at your backend. Use your computer's local IP while developing (for example `http://192.168.1.5:3000/api`), or your deployed URL.

```bash
npx expo start
```

Scan the QR code with Expo Go.

## API

All book routes need an `Authorization: Bearer <token>` header.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create an account |
| POST | `/api/auth/login` | Log in, returns a token |
| GET | `/api/books/grouped?page=1&limit=5&search=harry` | Books grouped by title, with search |
| GET | `/api/books/group/:titleKey` | All reviews for one book |
| GET | `/api/books/user` | Reviews written by the logged-in user |
| POST | `/api/books` | Share a new book review |
| PUT | `/api/books/:id` | Edit your review (caption, rating, optional new image) |
| DELETE | `/api/books/:id` | Delete your review |

## Build an Android APK

The project uses EAS Build. The `preview` profile produces an installable APK.

```bash
cd mobile
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

When the build finishes, EAS prints a download link and a QR code.

## Deployment notes

- The API runs on Render. Set the same environment variables from the `.env` example in the Render dashboard.
- Setting `API_URL` (the public URL of the service) on Render turns on a keep-alive ping every 14 minutes. On the free plan the first request after a long idle period can still take 30 to 50 seconds.
- Existing data from before the grouping feature can be migrated with `backend/src/scripts/backfillTitleKey.js`.

## Roadmap

- Rate limiting on auth routes
- Likes or helpful votes on reviews
- Profile photo upload
- Secure token storage with `expo-secure-store`

## Author

Dhruv, BSc IT student and Android developer.
