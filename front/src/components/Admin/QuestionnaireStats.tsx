import React, { useEffect, useState } from 'react';
import { Card, Table, Typography, Button, message, Spin, Select, Row, Col } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { get } from '../../utils/request';
import { useParams } from 'react-router-dom';
import ReactECharts from 'echarts-for-react';
import areaOptions from '../Questionnaire/areaOptions';

const { Title } = Typography;

interface DimensionScore {
  dimension_id: number;
  dimension_name: string;
  avg_score: number;
}

interface LevelStat {
  level: string;
  count: number;
}

interface BasicQuestion {
  id: number;
  text: string;
  type: string;
}

interface LevelByBasic {
  level: string;
  option: string;
  count: number;
}

interface StatsData {
  total_submissions: number;
  dimension_scores: DimensionScore[];
  raw_answers: any[];
  area_stats: Record<string, number>;
  address_questions: { id: number; text: string }[];
  area_stats_raw: any[];
  area_level_stats_raw: any[];
}

function getAreaNameByCodes(codes: string[] | number[]): string {
  let result: string[] = [];
  let options = areaOptions;
  for (const code of codes) {
    const found = options.find(opt => String(opt.value) === String(code));
    if (!found) break;
    result.push(found.label);
    options = found.children || [];
  }
  return result.join('/');
}

const QuestionnaireStats: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<StatsData | null>(null);
  const [levelStats, setLevelStats] = useState<LevelStat[]>([]);
  const [basicQuestions, setBasicQuestions] = useState<BasicQuestion[]>([]);
  const [selectedBasicQ, setSelectedBasicQ] = useState<number | null>(null);
  const [levelByBasic, setLevelByBasic] = useState<LevelByBasic[]>([]);
  const [selectedAddressQ, setSelectedAddressQ] = useState<number | undefined>(undefined);
  const [areaLevel, setAreaLevel] = useState<'province' | 'city' | 'district'>('province');
  const [addressQuestions, setAddressQuestions] = useState<{ id: number; text: string }[]>([]);
  const [areaStatsRaw, setAreaStatsRaw] = useState<any[]>([]);
  const [areaLevelStatsRaw, setAreaLevelStatsRaw] = useState<any[]>([]);
  const [dimensionWeights, setDimensionWeights] = useState<Record<number, number>>({});

  // 简化的数据加载逻辑
  useEffect(() => {
    if (!id) return;
    
    const loadStats = async () => {
      setLoading(true);
      try {
        // 并行加载所有数据
        const [overviewRes, levelRes, basicRes, questionnaireRes] = await Promise.all([
          get(`/api/stats/questionnaire/${id}/overview`),
          get(`/api/stats/questionnaire/${id}/level-stats`),
          get(`/api/stats/questionnaire/${id}/all-basic-questions`),
          get(`/api/questionnaire/${id}`)
        ]);

        const overviewData = overviewRes.data;
        const levelData = levelRes.data;
        const basicData = basicRes.data;
        const questionnaireData = questionnaireRes.data;
        
        setStats(overviewData);
        setAddressQuestions(overviewData?.address_questions || []);
        setAreaStatsRaw(overviewData?.area_stats_raw || []);
        setAreaLevelStatsRaw(overviewData?.area_level_stats_raw || []);
        
        if ((overviewData?.address_questions || []).length > 0) {
          setSelectedAddressQ(overviewData.address_questions[0].id);
        }
        
        setLevelStats(levelData || []);
        setBasicQuestions((basicData || []).filter((q: any) => q.type === 'single'));
        
        const dims = (questionnaireData?.dimensions || []);
        const weightMap: Record<number, number> = {};
        dims.forEach((d: any) => {
          weightMap[d.id] = typeof d.weight === 'number' ? d.weight : 1;
        });
        setDimensionWeights(weightMap);
        
      } catch (error) {
        console.error('Failed to load stats:', error);
        message.error('加载统计数据失败');
      } finally {
        setLoading(false);
      }
    };

    loadStats();
  }, [id]);

  // 加载基础题目关联数据
  useEffect(() => {
    if (!id || !selectedBasicQ) return;
    
    const loadLevelByBasic = async () => {
      try {
        const res = await get(`/api/stats/questionnaire/${id}/level-by-basic/${selectedBasicQ}`);
        setLevelByBasic(res.data || []);
      } catch (error) {
        console.error('Failed to fetch level by basic:', error);
        // 静默失败，不影响主功能
      }
    };

    loadLevelByBasic();
  }, [id, selectedBasicQ]);

  // 饼图 option
  const pieOption = {
    title: { text: '评估等级分布', left: 'center' },
    tooltip: { trigger: 'item' },
    legend: { orient: 'vertical', left: 'left' },
    series: [
      {
        name: '人数',
        type: 'pie',
        radius: '50%',
        data: levelStats
          .filter(item => item.level)
          .map(item => ({ name: item.level, value: item.count })),
        emphasis: { itemStyle: { shadowBlur: 10, shadowOffsetX: 0, shadowColor: 'rgba(0, 0, 0, 0.5)' } },
        label: {
          show: true,
          formatter: '{b}: {c} ({d}%)'
        }
      }
    ]
  };

  // 柱状图 option (堆叠样式)
  let barOption = undefined;
  if (levelByBasic.length > 0) {
    const levels = Array.from(new Set(levelByBasic.map(i => i.level)));
    const options = Array.from(new Set(levelByBasic.map(i => i.option)));
    barOption = {
      tooltip: { trigger: 'axis' },
      legend: { data: levels },
      xAxis: { type: 'category', data: options },
      yAxis: { type: 'value' },
      series: levels.map(level => ({
        name: level,
        type: 'bar',
        stack: 'total',
        data: options.map(opt => {
          const found = levelByBasic.find(item => item.level === level && item.option === opt);
          return found ? found.count : 0;
        }),
        emphasis: { focus: 'series' }
      }))
    };
  }

  // 雷达图数据和样式
  const filteredDimensions = (stats?.dimension_scores || []).filter(d => d.dimension_name !== '用户基本信息(不参与得分评估)');
  const maxScore = 20;
  const dimensions = filteredDimensions.map(d => ({
    name: d.dimension_name,
    max: maxScore,
  }));
  const scores = filteredDimensions.map(d => d.avg_score);

  const radarOption = {
    tooltip: {
      trigger: 'item',
      formatter: '{b}: {c}分',
      backgroundColor: 'rgba(255, 255, 255, 0.95)',
      borderColor: '#1890ff',
      borderWidth: 1,
      textStyle: {
        color: '#333',
        fontSize: 14
      },
      padding: [8, 12]
    },
    grid: {
      left: '10%',
      right: '10%',
      top: '15%',
      bottom: '15%'
    },
    radar: {
      indicator: dimensions,
      radius: '65%',
      center: ['50%', '50%'],
      splitNumber: 4,
      shape: 'polygon',
      axisName: {
        color: '#333',
        fontSize: 13,
        fontWeight: 500,
        backgroundColor: 'rgba(255,255,255,0.95)',
        borderRadius: 4,
        padding: [4, 8],
        rich: {
          name: {
            fontSize: 13,
            fontWeight: 500,
            lineHeight: 16
          }
        }
      },
      axisNameGap: 20,
      splitLine: {
        lineStyle: {
          color: '#e8e8e8',
          width: 1,
          type: 'solid'
        },
      },
      splitArea: {
        show: true,
        areaStyle: {
          color: [
            'rgba(24,144,255,0.05)', 
            'rgba(24,144,255,0.02)', 
            'rgba(24,144,255,0.01)',
            'transparent'
          ],
        },
      },
      axisLine: {
        lineStyle: {
          color: '#d9d9d9',
          width: 1,
        },
      },
      axisTick: {
        show: false
      }
    },
    series: [
      {
        name: '维度平均分',
        type: 'radar',
        data: [
          {
            value: scores,
            name: '平均分',
            areaStyle: {
              color: 'rgba(24,144,255,0.2)',
            },
            lineStyle: {
              color: '#1890ff',
              width: 3,
            },
            symbol: 'circle',
            symbolSize: 8,
            itemStyle: {
              color: '#1890ff',
              borderColor: '#fff',
              borderWidth: 2,
            },
          },
        ],
      },
    ],
    animation: true,
    animationDuration: 1000,
    animationEasing: 'cubicOut'
  };

  // 区域 × 评估等级 聚合
  function aggregateAreaLevelStats(raw: any[], questionId: number | undefined, level: 'province' | 'city' | 'district') {
    if (!questionId) return { areaList: [], levelList: [], data: [] };
    const filtered = raw.filter(item => Number(item.question_id) === Number(questionId) && item.level);
    const levelSet = new Set(filtered.map(item => item.level));
    const levelList = Array.from(levelSet);
    const areaMap: Record<string, Record<string, number>> = {};
    filtered.forEach(item => {
      let key = '';
      if (level === 'province') key = item.area[0];
      else if (level === 'city') key = item.area.slice(0, 2).join('/');
      else if (level === 'district') key = item.area.slice(0, 3).join('/');
      if (!key) return;
      if (!areaMap[key]) areaMap[key] = {};
      areaMap[key][item.level] = (areaMap[key][item.level] || 0) + 1;
    });
    const areaList = Object.keys(areaMap);
    const data = areaList.map(area => {
      const row: any = { area, areaName: getAreaNameByCodes(area.split('/')) };
      levelList.forEach(lv => {
        row[lv] = areaMap[area][lv] || 0;
      });
      return row;
    });
    return { areaList, levelList, data };
  }

  // 区域 × 评估等级 聚合结果
  const areaLevelAgg = aggregateAreaLevelStats(areaLevelStatsRaw, selectedAddressQ, areaLevel);

  // 区域 × 评估等级 堆叠柱状图 option
  const areaLevelBarOption = {
    tooltip: { trigger: 'axis' },
    legend: { data: areaLevelAgg.levelList },
    xAxis: { type: 'category', data: areaLevelAgg.data.map(i => i.areaName) },
    yAxis: { type: 'value' },
    series: areaLevelAgg.levelList.map((lv: string) => ({
      name: lv,
      type: 'bar',
      stack: 'total',
      data: areaLevelAgg.data.map((i: any) => i[lv]),
      emphasis: { focus: 'series' }
    }))
  };

  // 导出CSV
  const handleExport = () => {
    if (!stats || !stats.raw_answers) return;
    const header = Object.keys(stats.raw_answers[0]).join(',');
    const rows = stats.raw_answers.map((row: any) => Object.values(row).join(','));
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'answers.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  // 计算加权平均分
  let weightedSum = 0;
  let totalWeight = 0;
  (stats?.dimension_scores || []).forEach(d => {
    const w = dimensionWeights[d.dimension_id] ?? 1;
    weightedSum += d.avg_score * w;
    totalWeight += w;
  });
  const weightedAvg = totalWeight > 0 ? (weightedSum / totalWeight).toFixed(2) : '0.00';

  const columns = [
    {
      title: '维度',
      dataIndex: 'dimension_name',
      key: 'dimension_name',
      width: '40%',
    },
    {
      title: '平均分',
      dataIndex: 'avg_score',
      key: 'avg_score',
      width: '30%',
      render: (score: number) => score.toFixed(2),
    },
    {
      title: '权重',
      key: 'weight',
      width: '30%',
      render: (_: any, record: DimensionScore) => {
        const weight = dimensionWeights[record.dimension_id] ?? 1;
        return weight === 1 ? '默认' : weight.toFixed(2);
      },
    },
  ];

  return (
    <div style={{ padding: '24px' }}>
      <Spin spinning={loading} tip="加载统计中...">
        <Title level={2}>问卷统计</Title>
        
        <Row gutter={16} style={{ marginBottom: 24 }}>
          <Col span={8}>
            <Card title="总提交数">
              <div style={{ fontSize: '32px', fontWeight: 'bold', color: '#1890ff' }}>
                {stats?.total_submissions || 0}
              </div>
            </Card>
          </Col>
          <Col span={8}>
            <Card title="加权平均分">
              <div style={{ fontSize: '32px', fontWeight: 'bold', color: '#52c41a' }}>
                {weightedAvg}
              </div>
            </Card>
          </Col>
          <Col span={8}>
            <Card title="维度数">
              <div style={{ fontSize: '32px', fontWeight: 'bold', color: '#fa8c16' }}>
                {(stats?.dimension_scores || []).length}
              </div>
            </Card>
          </Col>
        </Row>

        <Card title="维度平均分" style={{ marginBottom: 24 }}>
          <Table
            columns={columns}
            dataSource={stats?.dimension_scores || []}
            rowKey="dimension_id"
            pagination={false}
            size="middle"
          />
        </Card>

        <Row gutter={16} style={{ marginBottom: 24 }}>
          <Col span={12}>
            <Card title="评估等级分布">
              {levelStats.length > 0 ? (
                <ReactECharts option={pieOption} style={{ height: '300px' }} />
              ) : (
                <div style={{ textAlign: 'center', padding: '50px', color: '#999' }}>
                  暂无数据
                </div>
              )}
            </Card>
          </Col>
          <Col span={12}>
            <Card title="维度平均分雷达图">
              {filteredDimensions.length > 0 ? (
                <ReactECharts option={radarOption} style={{ height: '300px' }} />
              ) : (
                <div style={{ textAlign: 'center', padding: '50px', color: '#999' }}>
                  暂无维度数据
                </div>
              )}
            </Card>
          </Col>
        </Row>

        {basicQuestions.length > 0 && (
          <Card title="基础题目与评估等级关联" style={{ marginBottom: 24 }}>
            <div style={{ marginBottom: 16 }}>
              <Select
                placeholder="选择基础题目"
                style={{ width: 300 }}
                value={selectedBasicQ}
                onChange={setSelectedBasicQ}
                options={basicQuestions.map(q => ({ label: q.text, value: q.id }))}
              />
            </div>
            {levelByBasic.length > 0 ? (
              <ReactECharts option={barOption} style={{ height: '300px' }} />
            ) : (
              <div style={{ textAlign: 'center', padding: '30px', color: '#999' }}>
                选择基础题目后显示关联数据
              </div>
            )}
          </Card>
        )}

        {addressQuestions.length > 0 && (
          <Card title="区域分布统计" style={{ marginBottom: 24 }}>
            <div style={{ marginBottom: 16 }}>
              <Select
                placeholder="选择地址题目"
                style={{ width: 200, marginRight: 16 }}
                value={selectedAddressQ}
                onChange={setSelectedAddressQ}
                options={addressQuestions.map(q => ({ label: q.text, value: q.id }))}
              />
              <Select
                placeholder="选择统计级别"
                style={{ width: 120 }}
                value={areaLevel}
                onChange={(value) => setAreaLevel(value)}
                options={[
                  { label: '省份', value: 'province' },
                  { label: '城市', value: 'city' },
                  { label: '区县', value: 'district' }
                ]}
              />
            </div>
            {areaLevelAgg.data.length > 0 ? (
              <ReactECharts option={areaLevelBarOption} style={{ height: '300px' }} />
            ) : (
              <div style={{ textAlign: 'center', padding: '30px', color: '#999' }}>
                该区域暂无数据
              </div>
            )}
          </Card>
        )}

        <Card title="原始答卷数据">
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            onClick={handleExport}
            style={{ marginBottom: 16 }}
          >
            导出CSV
          </Button>
          <div style={{ maxHeight: '400px', overflow: 'auto', border: '1px solid #f0f0f0', padding: '16px', backgroundColor: '#fafafa' }}>
            <pre style={{ margin: 0, fontSize: '12px' }}>
              {JSON.stringify(stats?.raw_answers || [], null, 2)}
            </pre>
          </div>
        </Card>
      </Spin>
    </div>
  );
};

export default QuestionnaireStats;