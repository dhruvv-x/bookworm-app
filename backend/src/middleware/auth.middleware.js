import jwt from "jsonwebtoken";
import User from "../models/User.js";

const protectRoute = async (req, res, next) => {
  try {
    // Header se token nikalo: "Authorization: Bearer <token>"
    const authHeader = req.header("Authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ message: "No authentication token, access denied" });
    }

    const token = authHeader.slice("Bearer ".length);

    let decoded;
    try {
      // Pin the algorithm: never let the token decide how it is verified.
      decoded = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ["HS256"],
      });
    } catch (error) {
      // The app uses this code to know it should silently refresh.
      if (error.name === "TokenExpiredError") {
        return res
          .status(401)
          .json({ message: "Access token expired", code: "TOKEN_EXPIRED" });
      }
      return res
        .status(401)
        .json({ message: "Token is not valid", code: "TOKEN_INVALID" });
    }

    // Token ke userId se user dhoondo (password ke bina)
    const user = await User.findById(decoded.userId).select("-password");

    if (!user) {
      return res
        .status(401)
        .json({ message: "Token is not valid", code: "TOKEN_INVALID" });
    }

    // User ko request mein attach karo, taaki aage ke routes use kar sakein
    req.user = user;
    next();
  } catch (error) {
    // A real server problem (e.g. database down) is NOT a bad token.
    next(error);
  }
};

export default protectRoute;
