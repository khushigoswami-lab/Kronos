import { NextResponse } from "next/server";

// B12: this legacy global PPT endpoint is permanently retired. Keep every
// legacy method bodyless so no request can reach a renderer, database, or
// mutable global meeting-data state.
const gone = () => new NextResponse(null, { status: 410 });

export { gone as GET, gone as POST, gone as PUT, gone as PATCH, gone as DELETE, gone as OPTIONS };
