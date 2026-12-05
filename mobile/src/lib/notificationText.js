// Turns a notification from the API into the sentence shown in the list.
// Returns { names, message } so the screen can draw the names in bold.

const quoted = (title) => `“${title}”`;

const namesOf = (n) => {
  const list = (n.actors || []).map((a) => a.username);
  const total = Math.max(n.actorCount || 1, list.length);
  const rest = total - list.length;

  if (list.length === 0) return "Someone";
  if (total === 1) return list[0];
  if (total === 2) return `${list[0]} and ${list[1]}`;
  if (rest <= 0) return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `${list.join(", ")} and ${rest} ${rest === 1 ? "other" : "others"}`;
};

export const describeNotification = (n) => {
  const names = namesOf(n);
  const book = quoted(n.bookTitle);

  switch (n.type) {
    case "like":
      return { names, message: ` liked your review of ${book}.` };
    case "comment":
      return { names, message: ` commented on your review of ${book}.` };
    case "reply":
      return { names, message: ` replied to your comment on ${book}.` };
    case "mention":
      return { names, message: ` mentioned you in a comment on ${book}.` };
    case "new_review":
      return { names, message: ` also reviewed ${book}.` };
    default:
      return { names, message: " sent you an update." };
  }
};

// Where does tapping a notification go? -> { pathname, params }
export const targetOf = (n) => {
  if (n.commentId && n.reviewId) {
    return {
      pathname: "/comments/[reviewId]",
      params: { reviewId: String(n.reviewId), commentId: String(n.commentId) },
    };
  }
  return {
    pathname: "/book/[titleKey]",
    params: { titleKey: n.titleKey, reviewId: String(n.reviewId || "") },
  };
};

const DAY = 24 * 60 * 60 * 1000;

// "New" = unread when the screen opened. The rest by age.
export const sectionOf = (n, wasUnread, now = Date.now()) => {
  if (wasUnread) return "New";
  const age = now - new Date(n.createdAt).getTime();
  if (age < DAY) return "Today";
  if (age < 7 * DAY) return "This week";
  return "Earlier";
};

export const SECTION_ORDER = ["New", "Today", "This week", "Earlier"];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const timeAgo = (iso, now = Date.now()) => {
  const d = new Date(iso);
  const s = Math.floor((now - d.getTime()) / 1000);
  if (s < 60) return "now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
