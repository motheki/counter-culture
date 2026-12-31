/** Retired public endpoint. Historical private records are left untouched. */
function gone(): Response {
  return Response.json(
    { code: "GONE", message: "The public board API has been retired." },
    {
      status: 410,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

// No request/body parsing, capability handling, database imports, or mutations.
export { gone as GET, gone as POST, gone as PUT, gone as PATCH, gone as DELETE, gone as OPTIONS };
