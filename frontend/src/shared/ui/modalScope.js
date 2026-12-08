import { createContext, useContext } from "react";

export const ModalScope = createContext(null);
export const useModalOwner = () => useContext(ModalScope);
export { topModal, activeModalOwner, registerModal, belongsToModal, modalTabStops, focusElement } from "./modalFocus";
