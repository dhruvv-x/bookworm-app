// Turns a failed API response body into one string for Alert.alert().
// Backend shape: { message: "first problem", errors?: [{ field, message }] }
export const getErrorMessage = (data, fallback = "Something went wrong") => {
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors.map((e) => `• ${e.message}`).join("\n");
  }
  return data?.message || fallback;
};