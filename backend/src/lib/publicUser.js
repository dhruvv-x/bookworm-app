// The user as the app sees it (never the password or push tokens).
export const publicUser = (user) => ({
  id: user._id,
  username: user.username,
  email: user.email,
  profileImage: user.profileImage,
  usernameInfoSeen: !!user.usernameInfoSeen,
});
