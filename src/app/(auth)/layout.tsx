export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <div className="flex justify-center">
            <div className="w-16 h-16 bg-bni-red rounded-full flex items-center justify-center">
              <span className="text-white font-bold text-2xl">BNI</span>
            </div>
          </div>
          <h1 className="mt-4 text-3xl font-bold text-gray-900 dark:text-white">TLR Tracker</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Traffic Light Report Management System
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}
