/** True only for builds made with VITE_EXAM_MODE=firebase. Kept free of SDK imports so other builds stay lean. */
export const firebaseMode = import.meta.env.VITE_EXAM_MODE === 'firebase';
