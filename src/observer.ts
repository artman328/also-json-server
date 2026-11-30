import { Adapter } from 'lowdb'

// Lowdb adapter to observe read/write events
export class Observer<T> {
  #adapter: Adapter<T>

  onReadStart = function () {
    return
  }

  onReadEnd: (data: T | null) => void = function () {
    return
  }

  onWriteStart = function () {
    return
  }

  onWriteEnd = function () {
    return
  }

  constructor(adapter: Adapter<T>) {
    this.#adapter = adapter
  }

  async read() {
    this.onReadStart()
    const data = await this.#adapter.read()
    this.onReadEnd(data)
    return data
  }

  async write(arg: T) {
    this.onWriteStart()
    try {
      await this.#adapter.write(arg)
    } finally {
      // Must run on failure too. A write that throws used to leave
      // `writing === true` forever, which silently disabled the file watcher
      // for the rest of the process lifetime.
      this.onWriteEnd()
    }
  }
}
