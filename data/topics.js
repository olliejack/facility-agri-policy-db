/* 本文件由 tools/tag-topics.js 根据 data/topics.json 自动生成，请勿手工编辑。 */
window.TOPIC_DICTIONARY = {
  "version": "1.0",
  "updatedAt": "2026-12-20",
  "notice": "专题标签仅作检索与对比索引，不代表对该设施在该类土地上允许建设的结论；每条标签在政策记录中保留对应条款证据（standardTopics）。",
  "groups": [
    {
      "id": "facility_type",
      "label": "按设施类型",
      "homeTitle": "按设施类型查找",
      "items": [
        {
          "code": "greenhouse",
          "label": "智能玻璃温室 / 连栋温室",
          "query": "连栋温室",
          "patterns": [
            "连栋温室",
            "玻璃温室",
            "智能温室",
            "温室大棚",
            "温室"
          ]
        },
        {
          "code": "solar_greenhouse",
          "label": "日光温室",
          "query": "日光温室",
          "patterns": [
            "日光温室"
          ]
        },
        {
          "code": "seedling",
          "label": "育苗设施",
          "query": "育苗",
          "patterns": [
            "育苗",
            "育种育苗",
            "组培",
            "催芽",
            "嫁接愈合"
          ]
        },
        {
          "code": "livestock",
          "label": "设施畜禽养殖",
          "query": "畜禽",
          "patterns": [
            "畜禽养殖",
            "畜禽",
            "畜牧",
            "养殖设施"
          ]
        },
        {
          "code": "aquaculture",
          "label": "设施水产养殖",
          "query": "水产",
          "patterns": [
            "水产养殖",
            "水产"
          ]
        },
        {
          "code": "edible_fungi",
          "label": "食用菌生产设施",
          "query": "食用菌",
          "patterns": [
            "食用菌",
            "养菌"
          ]
        }
      ]
    },
    {
      "id": "land_type",
      "label": "按土地属性",
      "homeTitle": "按土地属性查找",
      "items": [
        {
          "code": "cultivated_land",
          "label": "耕地",
          "query": "耕地",
          "patterns": [
            "耕地",
            "耕作层"
          ]
        },
        {
          "code": "permanent_basic_farmland",
          "label": "永久基本农田",
          "query": "永久基本农田",
          "patterns": [
            "永久基本农田"
          ]
        },
        {
          "code": "garden_land",
          "label": "园地",
          "query": "园地",
          "patterns": [
            "园地"
          ]
        },
        {
          "code": "forest_land",
          "label": "林地",
          "query": "林地",
          "patterns": [
            "林地",
            "用林"
          ]
        },
        {
          "code": "other_agri_land",
          "label": "其他农业用地 / 未利用地",
          "query": "未利用地",
          "patterns": [
            "未利用地",
            "其他土地",
            "其他农用地",
            "荒山",
            "荒坡",
            "盐碱地",
            "戈壁",
            "荒漠"
          ]
        }
      ]
    },
    {
      "id": "construction",
      "label": "按建设内容",
      "homeTitle": "按建设内容查找",
      "items": [
        {
          "code": "production_facility",
          "label": "生产设施",
          "query": "生产设施",
          "patterns": [
            "生产设施"
          ]
        },
        {
          "code": "auxiliary_facility",
          "label": "辅助设施（含附属设施）",
          "query": "辅助设施",
          "patterns": [
            "辅助设施",
            "附属设施",
            "附属（配套）设施",
            "附属(配套)设施",
            "附属、配套设施",
            "附属配套设施"
          ]
        },
        {
          "code": "supporting_facility",
          "label": "配套设施",
          "query": "配套设施",
          "patterns": [
            "配套设施",
            "配套建筑",
            "配建设施"
          ]
        },
        {
          "code": "management_house",
          "label": "管理用房 / 看护房",
          "query": "看护房",
          "patterns": [
            "看护房",
            "管理用房",
            "耳房",
            "管护房"
          ]
        },
        {
          "code": "road_site",
          "label": "道路及场地",
          "query": "道路",
          "patterns": [
            "内部道路",
            "场内道路",
            "道路",
            "晾晒场",
            "堆场",
            "场地"
          ]
        },
        {
          "code": "equipment_room",
          "label": "冷库、锅炉、变配电、环保处理等设备用房",
          "query": "冷库",
          "patterns": [
            "冷库",
            "锅炉",
            "变配电",
            "配电室",
            "环保处理",
            "污水处理",
            "废弃物处理",
            "废弃物处置",
            "烘干",
            "仓储保鲜",
            "分拣包装",
            "水肥一体化首部",
            "环控系统"
          ]
        }
      ]
    },
    {
      "id": "management",
      "label": "按管理事项",
      "items": [
        {
          "code": "site_selection",
          "label": "选址",
          "patterns": [
            "选址"
          ]
        },
        {
          "code": "filing",
          "label": "备案",
          "patterns": [
            "备案"
          ]
        },
        {
          "code": "scale_ratio",
          "label": "规模 / 比例",
          "patterns": [
            "比例",
            "规模(?!化)",
            "亩",
            "平方米",
            "㎡"
          ]
        },
        {
          "code": "construction_standard",
          "label": "建设标准",
          "patterns": [
            "建设标准",
            "檐高",
            "层数",
            "构筑物",
            "单层",
            "建筑面积",
            "不超过.*层"
          ]
        },
        {
          "code": "land_use_control",
          "label": "用途管制",
          "patterns": [
            "用途管制",
            "用途管理",
            "农用地管理",
            "建设用地",
            "按原土地用途",
            "按耕地地类",
            "地类管理"
          ]
        },
        {
          "code": "acceptance",
          "label": "验收",
          "patterns": [
            "验收",
            "核验"
          ]
        },
        {
          "code": "registration",
          "label": "登记",
          "patterns": [
            "登记",
            "权证",
            "确权"
          ]
        },
        {
          "code": "supervision",
          "label": "监管",
          "patterns": [
            "监管",
            "巡查",
            "一票否决",
            "撤销备案",
            "注销备案",
            "执法"
          ]
        },
        {
          "code": "exit_reclamation",
          "label": "退出复垦",
          "patterns": [
            "复垦",
            "退出",
            "恢复原状",
            "恢复土地",
            "还耕",
            "恢复种植条件"
          ]
        },
        {
          "code": "combination_supply",
          "label": "组合 / 点状供地",
          "patterns": [
            "组合供地",
            "点状供地",
            "作价入股",
            "入市"
          ]
        }
      ]
    }
  ],
  "compare": [
    {
      "id": "production",
      "label": "生产设施",
      "codes": [
        "production_facility"
      ]
    },
    {
      "id": "auxiliary",
      "label": "辅助设施",
      "codes": [
        "auxiliary_facility"
      ]
    },
    {
      "id": "supporting",
      "label": "配套设施",
      "codes": [
        "supporting_facility"
      ]
    },
    {
      "id": "land",
      "label": "土地属性",
      "codes": [
        "cultivated_land",
        "permanent_basic_farmland",
        "garden_land",
        "forest_land",
        "other_agri_land"
      ]
    },
    {
      "id": "scale",
      "label": "比例 / 规模",
      "codes": [
        "scale_ratio"
      ]
    },
    {
      "id": "filing",
      "label": "备案",
      "codes": [
        "filing"
      ]
    },
    {
      "id": "siting",
      "label": "选址",
      "codes": [
        "site_selection"
      ]
    },
    {
      "id": "restriction",
      "label": "建设限制",
      "codes": [
        "construction_standard",
        "land_use_control"
      ]
    },
    {
      "id": "exit",
      "label": "退出复垦",
      "codes": [
        "exit_reclamation"
      ]
    }
  ]
};
