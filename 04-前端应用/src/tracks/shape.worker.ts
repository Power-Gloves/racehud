import { fitVenue } from './shapeFit'

self.onmessage = event => self.postMessage(fitVenue(event.data))
