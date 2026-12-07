import React from "react";

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Unhandled UI Error:", error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.href = "/";
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#11110f] text-[#f4efe6] flex items-center justify-center px-6 py-16">
          <div className="max-w-md w-full bg-[#171715] border border-[#c6a15b]/25 rounded-2xl p-8 text-center shadow-2xl">
            <p className="text-[11px] uppercase tracking-[0.25em] text-[#c6a15b] mb-3 font-medium">
              The Decant Bar
            </p>
            <h1 className="text-2xl font-serif text-[#f4efe6] mb-3">
              Something went wrong
            </h1>
            <p className="text-sm text-[#a69f92] leading-relaxed mb-6">
              We encountered an unexpected display issue. Please reload the page or return to the homepage.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={this.handleReload}
                className="px-5 py-2.5 rounded-full bg-[#c6a15b] text-[#11110f] text-xs font-semibold uppercase tracking-[0.16em] hover:bg-[#d4b26f] transition-colors cursor-pointer"
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="px-5 py-2.5 rounded-full border border-[#c6a15b]/40 text-[#f4efe6] text-xs font-semibold uppercase tracking-[0.16em] hover:border-[#c6a15b] transition-colors cursor-pointer"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
