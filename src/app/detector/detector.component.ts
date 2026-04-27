import { Component } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { HttpClient, HttpClientModule } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);

interface PredictionResult {
  id: number;
  newsId: number;
  prediction: string;
  confidence: number;
  explanation: string;
  topFeatures: string;
  analyzedAt: string;
}

interface ModelPrediction {
  id: number;
  newsId: number;
  modelName: string;
  prediction: string;
  confidence: number;
  analyzedAt: string;
}

interface TopFeatures {
  fake_indicators: Array<{ word: string; score: number }>;
  real_indicators: Array<{ word: string; score: number }>;
}

@Component({
  selector: 'app-detector',
  standalone: true,
  imports: [FormsModule, HttpClientModule, RouterLink],
  templateUrl: './detector.component.html',
  styleUrl: './detector.component.css'
})
export class DetectorComponent {
  inputMode: 'text' | 'url' = 'text';
  articleText: string = '';
  articleUrl: string = '';
  isLoading: boolean = false;
  result: PredictionResult | null = null;
  modelPredictions: ModelPrediction[] = [];
  topFeatures: TopFeatures | null = null;
  error: string = '';
  chart: Chart | null = null;

  private apiUrl = 'http://localhost:8082/api';

  constructor(private http: HttpClient) {}

  analyzeArticle(): void {
    if (this.inputMode === 'text' && !this.articleText.trim()) {
      this.error = 'Please enter some text to analyze';
      return;
    }

    if (this.inputMode === 'url' && !this.articleUrl.trim()) {
      this.error = 'Please enter a valid URL';
      return;
    }

    this.isLoading = true;
    this.error = '';
    this.result = null;
    this.modelPredictions = [];
    this.topFeatures = null;

    const endpoint = this.inputMode === 'text' 
      ? `${this.apiUrl}/news/text` 
      : `${this.apiUrl}/news/url`;

    const payload = this.inputMode === 'text'
      ? { text: this.articleText }
      : { url: this.articleUrl };

    this.http.post<{ newsId: number }>(endpoint, payload).subscribe({
      next: (response) => {
        this.pollForResults(response.newsId);
      },
      error: (err) => {
        this.isLoading = false;
        this.error = 'Failed to submit article. Please try again.';
        console.error('Error submitting article:', err);
      }
    });
  }

  private pollForResults(newsId: number): void {
    const pollInterval = setInterval(() => {
      this.http.get<PredictionResult>(`${this.apiUrl}/news/${newsId}/prediction`).subscribe({
        next: (result) => {
          if (result && result.prediction) {
            this.result = result;
            
            try {
              if (result.topFeatures) {
                this.topFeatures = JSON.parse(result.topFeatures);
              }
            } catch (e) {
              console.error('Failed to parse topFeatures:', e);
              this.topFeatures = null;
            }
            
            this.loadModelPredictions(newsId);
            this.isLoading = false;
            clearInterval(pollInterval);
          }
        },
        error: (err) => {
          console.error('Error fetching results:', err);
        }
      });
    }, 2000);

    setTimeout(() => {
      if (this.isLoading) {
        clearInterval(pollInterval);
        this.isLoading = false;
        this.error = 'Analysis took too long. Please try again.';
      }
    }, 60000);
  }

  private loadModelPredictions(newsId: number): void {
    this.http.get<ModelPrediction[]>(`${this.apiUrl}/news/${newsId}/models`).subscribe({
      next: (predictions) => {
        this.modelPredictions = predictions;
        setTimeout(() => this.createChart(), 100);
      },
      error: (err) => {
        console.error('Error loading model predictions:', err);
      }
    });
  }

private createChart(): void {
    if (this.chart) {
      this.chart.destroy();
    }

    const canvas = document.getElementById('modelChart') as HTMLCanvasElement;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const labels = this.modelPredictions.map(p => p.modelName);
    const data = this.modelPredictions.map(p => p.confidence * 100);
    const colors = this.modelPredictions.map(p => 
      p.prediction === 'Fake' ? 'rgba(239, 68, 68, 0.8)' : 'rgba(16, 185, 129, 0.8)'
    );

    this.chart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Confidence (%)',
          data: data,
          backgroundColor: colors,
          borderColor: colors.map(c => c.replace('0.8', '1')),
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            callbacks: {
              label: (context: any) => {
                const prediction = this.modelPredictions[context.dataIndex].prediction;
                const value = context.parsed?.y ?? 0;
                return `${prediction}: ${value.toFixed(2)}%`;
              }
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            title: {
              display: true,
              text: 'Confidence (%)'
            }
          },
          x: {
            title: {
              display: true,
              text: 'Model'
            }
          }
        }
      }
    });
  }

  getMaxScore(): number {
    if (!this.topFeatures) return 1;
    
    const fakeScores = this.topFeatures.fake_indicators?.map(f => f.score) || [];
    const realScores = this.topFeatures.real_indicators?.map(f => f.score) || [];
    const allScores = [...fakeScores, ...realScores];
    
    return allScores.length > 0 ? Math.max(...allScores) : 1;
  }

  analyzeAnother(): void {
    this.result = null;
    this.modelPredictions = [];
    this.topFeatures = null;
    this.articleText = '';
    this.articleUrl = '';
    this.error = '';
    if (this.chart) {
      this.chart.destroy();
      this.chart = null;
    }
  }

  shareResult(): void {
    if (!this.result) return;
    
    const shareText = `Fake News Detection Result: ${this.result.prediction} (${(this.result.confidence * 100).toFixed(1)}% confidence)`;
    
    if (navigator.share) {
      navigator.share({
        title: 'Fake News Detection Result',
        text: shareText
      }).catch(err => console.log('Error sharing:', err));
    } else {
      navigator.clipboard.writeText(shareText).then(() => {
        alert('Result copied to clipboard!');
      });
    }
  }

  clearError(): void {
    this.error = '';
  }
}