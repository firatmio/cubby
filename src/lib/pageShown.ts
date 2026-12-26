import { createContext } from "react";

/** Parçanın sayfası şu an ekranda mı (`Pages`). Açılmış sayfalar monte kalır; durmadan çizen parça buna bakıp durur. */
export const PageShown = createContext(true);
