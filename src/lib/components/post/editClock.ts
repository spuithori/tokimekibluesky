import { createSubscriber } from "svelte/reactivity";

class EditClock {
    #subscribe = createSubscriber((update) => {
        const interval = setInterval(update, 1000);
        return () => clearInterval(interval);
    });

    get now(): number {
        this.#subscribe();
        return Date.now();
    }
}

export const editClock = new EditClock();
